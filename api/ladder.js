const SYSTEM = [
  'You write pure ASCII ladder for a browser PLC trainer.',
  'Output only the ladder. No markdown, no structured text, no explanation.',
  'Each rung is a tag line that starts with | followed by a symbol line.',
  'Use ( ) for OTE, (U) for unlatch, (TON) for a timer, and (RES) to reset TON_1.',
  'A seal branch is a later line that names only the coil and has no symbol line.',
  'Comments start with //.',
  'Use only these tags: Start_PB, Stop_PB, Enable_SW, EStop_Latched, Motor_Run, Run_Lamp, Fault, Warning, Motor_Stop, AI_1, AI_2, AI_3, AI_Run, Rise_Edge, AI_Run_WasHigh, Hand_Mode, Off_Mode, Auto_Mode, Remote, Cycle_Enable, TON_1, DI_1 DI_2 DI_3 DI_4 DI_5 DI_6 DI_7 DI_8, DO_1 DO_2 DO_3 DO_4 DO_5 DO_6 DO_7 DO_8.',
  'Map a level or a pump to AI_Run and Motor_Run unless the user names AI_1, AI_2, or AI_3.',
  'Put the start compare and the stop compare on Motor_Run. Put !Off_Mode, !EStop_Latched, and !Fault on the start rung.',
  'Then unlatch Motor_Run from Off_Mode, from EStop_Latched, and from Fault.',
  'If the user asks for a warning while running, coil Warning from Motor_Run and unlatch Warning the same three ways.',
  'If the user asks for a rising warning, use Rise_Edge, TON_1, TON_1.TT, AI_Run_WasHigh, and (RES) on EStop_Latched.',
  'If the user does not ask for a warning, do not write Warning or any other unused coil.',
  'Match the start level, stop level, and safety in the user description.',
  'Example:',
  '// Pure ladder only',
  '| AI_Run >= 70  !Off_Mode  !EStop_Latched  !Fault  Motor_Run',
  '|----( )-----|',
  '| AI_Run <= 30  Motor_Run',
  '|----( )-----|',
  '| Off_Mode  Motor_Run',
  '|----(U)-----|',
  '| EStop_Latched  Motor_Run',
  '|----(U)-----|',
  '| Fault  Motor_Run',
  '|----(U)-----|'
].join('\n');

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
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const description = String((body && body.description) || '').slice(0, 2000).trim();
  if (!description) {
    res.status(400).json({ error: 'Describe the ladder' });
    return;
  }
  try {
    const response = await fetch('https://api.x.ai/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key
      },
      body: JSON.stringify({
        model: 'grok-4.7',
        store: false,
        input: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: description }
        ]
      })
    });
    const data = await response.json();
    const ladder = ladderText(data);
    if (!response.ok || !ladder.trim()) {
      res.status(502).json({ error: 'AI request failed' });
      return;
    }
    res.status(200).json({ ladder: ladder });
  } catch (e) {
    res.status(502).json({ error: 'AI request failed' });
  }
};
