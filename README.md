# PLC Sim

Browser trainer at https://plcsim.scadatoolbox.com. Version 0.44.

This page is not Studio 5000, and it does not open `.ACD` files. Export writes a PLC Sim XML file. Import reads that XML, or a small CSV record list.

## XML exchange

The root element is `plcsim`. A file from Export looks like this:

```xml
<plcsim version="0.44">
  <note>PLC Sim exchange. Not a Studio 5000 ACD file.</note>
  <tag type="BOOL" name="Flag"/>
  <tag type="INT" name="Count"/>
  <tag type="DINT" name="Buf" len="4"/>
  <tag type="REAL" name="Rate"/>
  <udt name="Motor">
    <member type="BOOL" name="Run"/>
    <member type="INT" name="Speed"/>
  </udt>
  <instance udt="Motor" name="Pump1"/>
  <task type="CONTINUOUS" name="MainTask"/>
  <rung>| Start_PB Pump1.Run</rung>
  <rung>|----] [----( )-----|</rung>
  <task type="PERIODIC" name="SlowTask" interval="1000"/>
  <sqo name="Light">
    <step>Red_Lamp</step>
    <step>Green_Lamp</step>
    <step>Yellow_Lamp</step>
  </sqo>
  <aoi name="MotorSeal">
    <in>Start</in>
    <in>Stop</in>
    <out>Run</out>
    <rung>| Start Stop Run</rung>
    <rung>| Run</rung>
  </aoi>
</plcsim>
```

`tag` types are `BOOL`, `INT`, `DINT`, and `REAL`. `len` is the array length. One `udt` is supported. `task` is `CONTINUOUS` or `PERIODIC`. `interval` is milliseconds. `rung` text is the same ASCII ladder line you type in the editor. `sqo` steps loop. `aoi` has `in`, `out`, and `rung` or structured text in those rungs.

## CSV exchange

The first field is the record type. A line that starts with `#` is a comment.

```csv
PLCSIM,0.44
TAG,BOOL,Flag
TAG,INT,Count
TAG,DINT,Buf,4
TAG,REAL,Rate
UDT,Motor,Run:BOOL,Speed:INT
INSTANCE,Motor,Pump1
TASK,CONTINUOUS,MainTask
RUNG,| Start_PB Pump1.Run
RUNG,|----] [----( )-----|
TASK,PERIODIC,SlowTask,1000
SQO,Light,Red_Lamp,Green_Lamp,Yellow_Lamp
AOI,MotorSeal,IN:Start,IN:Stop,OUT:Run
AOI_RUNG,| Start Stop Run
AOI_RUNG,| Run
END_AOI
```

Quote a field that contains a comma. `LINE,` followed by one editor line is also accepted and is copied into the editor as written.

## What the browser trainer does not do

- It does not open, save, or claim compatibility with Studio 5000 `.ACD` projects.
- The graphical ladder, function block, and SFC views are live pictures of the program. They are not a full editor.
- There is one add-on instruction, one user-defined type, one continuous task, and one periodic task.
- I/O is simulated. `DI_1`–`DI_8` come from the switches or the program. `DO_1`–`DO_8` change only when the program writes them. `AI_1`, `AI_2`, and `AI_3` come from the sliders or the program. `AI_Run` is the panel ramp.
