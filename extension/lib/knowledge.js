export const knowledge = [
  {id:'led',title:'LED 与限流电阻',tags:'led light diode resistor current limiting blink 发光 二极管 电阻 闪烁 限流',summary:'Uno D13 经 220–330Ω 电阻连接 LED 阳极，阴极接 GND。电阻必须串联，接线前核对极性。',detail:'以 5V 供电、红色 LED 压降约 2V、目标电流 10mA 为例，R=(5−2)/0.01=300Ω，可选常见的 330Ω。实际参数以元件规格为准。Wokwi 的 LED 引脚为 A（阳极）与 C（阴极）；Tinkercad 请悬停查看标注。',sources:[['Arduino Blink','https://docs.arduino.cc/built-in-examples/basics/Blink/']]},
  {id:'pot',title:'电位器接 A0',tags:'pot potentiometer analog humidity wiper 电位器 旋钮 模拟 湿度 滑动',summary:'两端接 5V 和 GND，滑动端接 A0。对调两端会反转读数方向。',detail:'Uno 的模拟读数通常为 0–1023，可用 map(raw,0,1023,0,100) 映射为湿度百分比。在 Tinkercad 中悬停确认滑动端；在 Wokwi 中使用 VCC、SIG、GND，SIG 接 A0。',sources:[['Arduino AnalogReadSerial','https://docs.arduino.cc/built-in-examples/basics/AnalogReadSerial/'],['Wokwi 电位器','https://docs.wokwi.com/parts/wokwi-potentiometer']]},
  {id:'motor',title:'电机与水泵驱动',tags:'motor pump transistor mosfet diode watering plant 电机 马达 水泵 驱动 三极管 晶体管 续流 浇水',summary:'电机正端接合适的电源，负端经驱动晶体管接地。控制端通过合适的电阻连接 Arduino，外部电源与 Arduino 共地。续流二极管跨接电机，带条纹端接电源正极。',detail:'GPIO 不能直接供电机使用。NPN 低端开关中，E 接 GND、C 接电机负端、B 经电阻接数字输出。引脚顺序、阻值及晶体管和二极管额定值必须匹配元件与堵转电流。Wokwi 演示水泵状态时可用 LED 代替，但不代表真实电机电路仿真。',sources:[['Arduino 晶体管电机控制','https://docs.arduino.cc/learn/electronics/transistor-motor-control/']]},
  {id:'breadboard',title:'面包板与电源轨',tags:'breadboard rail power short wire jumper 面包板 电源轨 短路 导线 接线',summary:'常见面包板中，中间槽两侧分别以每组五孔相连，两侧互不导通。电源轨可能分段，应核对具体布局。',detail:'不要把元件两端插入同一导通组。红蓝标记不代表电气连续，必要时桥接断开的电源轨。导线相交不代表连接；接线表应写明两端元件引脚或具体孔位。',sources:[['Tinkercad 电路指南','https://www.tinkercad.com/help-center/circuits']]},
  {id:'button',title:'按钮输入',tags:'button pushbutton pullup floating input 按钮 按键 开关 上拉 悬空',summary:'使用 INPUT_PULLUP 时，通过按钮将输入引脚接到 GND。松开为 HIGH，按下为 LOW。',detail:'四脚按钮通常有两组内部已连通的引脚。用悬停标注或资料确认配对，不要把始终导通的一对当开关。Wokwi 的 1.l/1.r 属于第一组，2.l/2.r 属于第二组。',sources:[['Arduino InputPullupSerial','https://docs.arduino.cc/built-in-examples/digital/InputPullupSerial/']]},
  {id:'plant',title:'浇水启停阈值',tags:'plant watering cactus rose hysteresis humidity moisture 植物 浇水 仙人掌 玫瑰 迟滞 湿度',summary:'湿度范围 0–100：仙人掌模式低于 10 开启、达到 40 关闭；玫瑰模式低于 30 开启、达到 90 关闭。',detail:'记录浇水状态，阈值区间内保持原状态。手动调节电位器模拟湿度回升。Tinkercad 用带驱动与续流保护的电机表示水泵；Wokwi 可用 LED 表示开关状态。此处是控制逻辑示例，不是植物养护标准。',sources:[]}
];
export function searchKnowledge(query) {
  const terms = String(query).toLowerCase().split(/[\s,，、]+/).filter(Boolean);
  if (!terms.length) return knowledge;
  return knowledge.map(item => ({item,score:terms.reduce((n,t)=>n+((item.title+' '+item.tags+' '+item.summary).toLowerCase().includes(t)?1:0),0)}))
    .filter(x=>x.score).sort((a,b)=>b.score-a.score).map(x=>x.item);
}
export const knowledgeContext = () => knowledge.map(({title,summary,detail,sources})=>({title,summary,detail,sources}));
