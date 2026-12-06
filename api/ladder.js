const prompts = require('./prompts.json');

const ALLOWED = {};
prompts.allowedTags.forEach((name) => { ALLOWED[name] = 1; });

function ladderText(data) {
  if (data && typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text;
  const chunks = [];
  const output = data && data.output;
  if (!Array.isArray(output)) return '';
  output.forEach((item) => {
    const content = item && item.content;
    if (!Array.isArray(content)) return;
    content.forEach((part) => {
      if (part && part.type === 'output_text' && part.text) chunks.push(part.text);
    });
  });
  return chunks.join('\n');
}

function cleanLadder(text) {
  let raw = String(text || '').replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '').trim();
  const start = raw.indexOf('//');
  const bar = raw.indexOf('|');
  const cut = start >= 0 && (bar < 0 || start < bar) ? start : bar;
  if (cut > 0) raw = raw.slice(cut);
  return raw.trim();
}

function tagsInLadder(text) {
  const found = [];
  String(text || '').split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || trimmed.indexOf('----') >= 0 || trimmed.indexOf('(') >= 0) return;
    trimmed.replace(/\|/g, ' ').trim().split(/\s+/).forEach((tok) => {
      const base = tok.replace(/^!/, '').split(/[.<>=]/)[0];
      if (base && /[A-Za-z_]/.test(base)) found.push(base);
    });
  });
  return found;
}

function ladderProblem(text) {
  const clean = cleanLadder(text);
  if (!clean || clean.indexOf('|') < 0) return 'The ladder has no ASCII rungs.';
  if (/:=|END_IF/i.test(clean)) return 'The ladder is structured text.';
  const tight = clean.split('\n').some((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) return false;
    return /[A-Za-z0-9_](?:<=|>=|<|>)/.test(trimmed) || /(?:<=|>=|<|>)[A-Za-z0-9_]/.test(trimmed);
  });
  if (tight) return 'Comparisons need spaces around the operator.';
  const tags = tagsInLadder(clean);
  if (!tags.length) return 'The ladder has no tag lines.';
  const bad = tags.filter((name) => !ALLOWED[name]);
  if (bad.length) return 'Unknown tag ' + bad[0] + '.';
  const hasMotor = tags.indexOf('Motor_Run') >= 0;
  const hasAlarm = tags.indexOf('Warning') >= 0 || tags.indexOf('Fault') >= 0;
  if (!hasMotor && !hasAlarm) return 'Coil Warning, Fault, or Motor_Run.';
  if (hasMotor) {
    if (tags.indexOf('Off_Mode') < 0) return 'Off_Mode is missing.';
    if (tags.indexOf('EStop_Latched') < 0) return 'EStop_Latched is missing.';
    if (tags.indexOf('Fault') < 0) return 'Fault is missing.';
  }
  if (clean.indexOf('|----( )-----|') < 0) return 'The run rung needs an ASCII coil symbol.';
  return '';
}

function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  return body || {};
}

async function complete(key, system, user, schemaName, schema) {
  const response = await fetch('https://api.x.ai/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + key
    },
    body: JSON.stringify({
      model: prompts.model,
      store: false,
      reasoning: { effort: 'low' },
      input: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      text: {
        format: {
          type: 'json_schema',
          name: schemaName,
          schema: schema,
          strict: true
        }
      }
    })
  });
  let data = {};
  try { data = await response.json(); } catch (e) { data = {}; }
  if (!response.ok) {
    const err = new Error('AI request failed');
    err.status = 502;
    throw err;
  }
  let parsed;
  try { parsed = JSON.parse(ladderText(data)); } catch (e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object') {
    const err = new Error('AI request failed');
    err.status = 502;
    throw err;
  }
  return parsed;
}

function mappingProblem(description, questions) {
  const ask = questions.map((q) => String(q.ask || '')).join('\n');
  const desc = String(description || '').toLowerCase();
  const digitalOnly = /door|window/.test(desc) && !/level|pressure|temp|flow|speed|transducer/.test(desc);
  if (digitalOnly) {
    if (!/DI_[1-8]/.test(ask)) return 'Map each door or window to a DI_ tag.';
    if (/AI_|analog|percent|0-100|setpoint|which analog|what level/i.test(ask)) return 'Do not ask analog limits for doors or windows.';
  }
  if (/level|pressure|temp|temperature|flow|speed|transducer/.test(desc)) {
    if (!/AI_(?:Run|[1-3])/.test(ask)) return 'Map the measurement to an AI_ tag.';
    const nums = desc.match(/\d+/g) || [];
    for (let i = 0; i < nums.length; i++) {
      if (ask.indexOf(nums[i]) < 0) return 'Keep the trip number ' + nums[i] + ' in a question.';
    }
  }
  if (/\besd\b|emergency stop|e-stop|estop/.test(desc) && ask.indexOf('EStop_Latched') < 0) {
    return 'Ask about EStop_Latched for ESD.';
  }
  if (/local switch|\blocal\b|hand mode|\bhand\b/.test(desc) && ask.indexOf('Hand_Mode') < 0) {
    return 'Ask about Hand_Mode for local control.';
  }
  if (/local switch/.test(desc) && (/AI_|DI_[1-8]/.test(ask))) {
    return 'A local switch is Hand_Mode, not an analog or a DI_.';
  }
  if (!/start/.test(desc) && ask.indexOf('Start_PB') >= 0) {
    return 'Do not ask about Start_PB unless the user mentioned a start button.';
  }
  return '';
}

function questionsProblem(questions) {
  if (!Array.isArray(questions) || questions.length < 3 || questions.length > 6) {
    return 'The AI did not return 3 to 6 questions.';
  }
  const seen = {};
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i] || {};
    const id = String(q.id || '');
    const ask = String(q.ask || '').trim();
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id) || seen[id]) return 'The AI returned an unusable question.';
    if (ask.length < 8 || ask.length > 400) return 'The AI returned an unusable question.';
    seen[id] = 1;
  }
  return '';
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' });
    return;
  }
  const key = process.env.XAI_API_KEY;
  if (!key) {
    res.status(503).json({ error: 'AI is not configured' });
    return;
  }
  const body = readBody(req);
  const step = String(body.step || '');
  const description = String(body.description || '').slice(0, 2000).trim();
  if (!description) {
    res.status(400).json({ error: 'Describe the project' });
    return;
  }
  try {
    if (step === 'questions') {
      let repair = '';
      let parsed = null;
      let problem = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const user = repair
          ? description + '\n\nThe previous questions were rejected: ' + repair + '\nAsk a new set that fixes that.'
          : description;
        parsed = await complete(
          key,
          prompts.questionsSystem,
          user,
          'wizard_questions',
          prompts.questionsSchema
        );
        problem = questionsProblem(parsed.questions) || mappingProblem(description, parsed.questions);
        if (!problem) break;
        repair = problem;
        parsed = null;
      }
      if (!parsed) {
        res.status(422).json({ error: problem || 'The AI returned an unusable question.' });
        return;
      }
      res.status(200).json({
        questions: parsed.questions.map((q) => ({ id: String(q.id), ask: String(q.ask).trim() }))
      });
      return;
    }
    if (step === 'ladder') {
      const answers = Array.isArray(body.answers) ? body.answers.slice(0, 6) : [];
      if (!answers.length) {
        res.status(400).json({ error: 'Answer the questions first' });
        return;
      }
      const lines = answers.map((item) => {
        const ask = String(item.ask || '').slice(0, 400).trim();
        const answer = String(item.answer || '').slice(0, 500).trim();
        return 'Question: ' + ask + '\nAnswer: ' + answer;
      });
      const repair = String(body.repair || '').slice(0, 500).trim();
      let user = 'Project:\n' + description + '\n\n' + lines.join('\n\n');
      if (repair) user += '\n\nThe previous ladder was rejected: ' + repair + '\nWrite a new ladder that fixes that.';
      const parsed = await complete(
        key,
        prompts.ladderSystem,
        user,
        'wizard_ladder',
        prompts.ladderSchema
      );
      const ladder = cleanLadder(parsed.ladder);
      const problem = ladderProblem(ladder);
      if (problem) {
        res.status(422).json({ error: problem });
        return;
      }
      res.status(200).json({
        ladder: ladder,
        explanation: String(parsed.explanation || '').trim().slice(0, 400)
      });
      return;
    }
    res.status(400).json({ error: 'Unknown step' });
  } catch (e) {
    res.status(e.status || 502).json({ error: 'AI request failed' });
  }
};
