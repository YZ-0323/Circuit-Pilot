export const ledPlan = (platform='wokwi') => ({
  platform,title:'Blink LED',summary:'An external LED on Arduino Uno blinks every second, starting from a blank circuit.',
  parts:[
    {id:'U1',name:'Arduino Uno',value:'5V',wokwi:{type:'wokwi-arduino-uno',attrs:{},left:0,top:0}},
    {id:'R1',name:'Resistor',value:'330Ω',wokwi:{type:'wokwi-resistor',attrs:{value:'330'},left:320,top:40,rotate:90}},
    {id:'L1',name:'LED',value:'Blue',wokwi:{type:'wokwi-led',attrs:{color:'blue'},left:440,top:40}},
  ],
  wires:[
    {from:{part:'U1',pin:'D13',wokwiPin:'13'},to:{part:'R1',pin:'1',wokwiPin:'1'},color:'blue',route:['v-20','h100']},
    {from:{part:'R1',pin:'2',wokwiPin:'2'},to:{part:'L1',pin:'Anode A',wokwiPin:'A'},color:'blue'},
    {from:{part:'L1',pin:'Cathode C',wokwiPin:'C'},to:{part:'U1',pin:'GND.1',wokwiPin:'GND.1'},color:'black'},
  ],
  steps:['Place the Uno, resistor, and LED.','Connect the three numbered wires.','Paste the code and run the simulation.'],
  checks:['Verify the resistor value is 330 ohms.','The LED alternates on and off every second.'],
  codeFilename:'sketch.ino',libraries:[],
  code:'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); delay(1000); digitalWrite(13, LOW); delay(1000); }\n',
});
