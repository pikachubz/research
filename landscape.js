// 本地绘制封面。没有外部图片请求，真实照片优先于插图。
(() => {
 const paintings = new Map();
 function paint(canvas, variant) {
  const hero=variant===0, w=hero?1400:740, h=380, c=canvas.getContext('2d');
  canvas.width=w*1.5; canvas.height=h*1.5; c.scale(1.5,1.5);
  let seed=9835+832*variant;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const [sky,pale,sun,far,mid,near,dark,water]=[
   ['#e5ebd9','#fbedd0','#d95d34','#adc2ae','#739f8b','#34766a','#123f39','#96b9ac'],
   ['#aed2d0','#ffeac4','#e96838','#a3b49e','#6e9180','#356a5f','#153e3a','#75a9a7'],
   ['#f4c88a','#ffe5b0','#fffae1','#db9470','#bc6047','#87463c','#3d3933','#eba469'],
   ['#436a85','#f1cfb4','#fff4c9','#829aa9','#496888','#284866','#183145','#6e98b3'],
   ['#d2dcc9','#faf1da','#cd7541','#a4b891','#718862','#436348','#233e32','#bcc4a6']
  ][variant];
  const line=(x,y,x2,y2,t,ink)=>{c.strokeStyle=ink;c.lineWidth=t;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke()};
  const poly=(pts,fill)=>{c.fillStyle=fill;c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill()};
  const disk=(x,y,r,ink)=>{c.fillStyle=ink;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
  const grad=(a,b,top,bottom)=>{const g=c.createLinearGradient(0,a,0,b);g.addColorStop(0,top);g.addColorStop(1,bottom);return g};
  const pine=(x,y,z,ink)=>{
   line(x,y,x,y-z,z*.027,ink);
   for(let j=.9;j>.14;j-=.067){
    const by=y-z+z*j, dx=z*j*(.12+rand()*.15);
    poly([[x,by-z*.21],[x-dx,by+z*.036],[x,by-z*.017],[x+dx*(.7+rand()*.55),by+z*.04]],ink)
   }
  };
  const sx=w*[.765,.35,.65,.53,.31][variant],sy=[99,117,94,79,100][variant],horizon=250;
  c.fillStyle=grad(0,horizon,sky,pale);c.fillRect(0,0,w,h);
  disk(sx,sy,hero?46:variant===3?29:48,sun);
  for(let k=0;k<32;k++){
   const x=rand()*w,y=25+rand()*130;
   for(let j=0;j<9;j++)line(x+rand()*70,y+j,x+rand()*126,y+j,1.4,pale+'44')
  }
  if(variant===3) for(let i=0;i<58;i++)disk(rand()*w,rand()*90,.4+rand()*.9,pale);
  function ridge(points,base,ink,rough=1,trees=0){
   let heights=[];
   function segment(a,b,z){
    if(b[0]-a[0]<3){heights.push(a);return}
    const p=[(a[0]+b[0])/2,(a[1]+b[1])/2+(rand()-.5)*z];
    segment(a,p,z*.59);segment(p,b,z*.59)
   }
   for(let i=1;i<points.length;i++)segment(points[i-1],points[i],rough*43);
   heights.push(points.at(-1));
   poly([...heights,[points.at(-1)[0],base],[points[0][0],base]],ink);
   if(trees) for(const [x,y] of heights) if(rand()<.61)pine(x,y+2,3+rand()*trees,ink);
  }
  const high=hero?[[0,320],[475,226],[710,163],[855,90],[954,142],[1098,175],[1270,61],[1400,101]]:
    [[0,135],[86,71],[208,176],[326,156],[451,variant===2?168:121],[578,variant===2?125:54],[740,157]];
  ridge(high,horizon,grad(65,258,far,pale),1.25);
  ridge(hero?[[0,310],[510,243],[784,151],[1033,221],[1246,128],[1400,94]]:
    [[0,102],[185,218],[447,146],[584,183],[740,115]],horizon,grad(92,256,mid,far),1.1,6);
  ridge([[0,173],[w*.18,194],[w*.36,229],[w*.57,246]],horizon,near,.55,18);
  ridge([[w*.66,248],[w*.87,203],[w,135]],horizon,near,.48,20);
  c.fillStyle=grad(horizon,h,pale,water);c.fillRect(0,horizon,w,h-horizon);
  for(let i=0;i<1500;i++){
   const x=rand()*w,y=horizon+rand()*132;
   line(x,y,x+rand()*48,y,.4+rand()*1.3,Math.abs(x-sx)<rand()*112?pale:rand()>.5?near+'30':pale+'99')
  }
  ridge([[w*.77,279],[w*.89,238],[w,235]],280,dark,.25,32);
  ridge([[0,275],[w*.15,283],[w*.27,304]],305,near,.2,28);
  if(variant===2||variant===4){
    const x=w*.71,y=281;
    ridge([[x-133,309],[x,271],[w,258]],310,dark,.28,6);
    c.fillStyle=pale;c.fillRect(x-33,y-44,60,45);
    poly([[x-42,y-43],[x-18,y-72],[x+30,y-72],[x+42,y-43]],dark);
    c.fillStyle=near;c.fillRect(x-20,y-28,12,28);c.fillRect(x+4,y-28,13,13);
    pine(x+59,y,112,dark);pine(x+86,y,91,dark);
  }else{
    const x=hero?979:w*.41,y=301;
    poly([[x-30,y],[x+34,y-1],[x+25,y+7],[x-17,y+8]],dark);
    line(x,y,x,y-61,1.6,dark);poly([[x-2,y-58],[x-24,y-8],[x-2,y-6]],variant===3?pale:'#b8542e');
    poly([[x+3,y-48],[x+4,y-6],[x+20,y-9]],'#fff4cf');
    for(let i=0;i<13;i++)line(x-rand()*25,y+11+i*2,x+rand()*21,y+11+i*2,1.2,near+'80');
  }
  for(let i=0;i<6;i++){
    const x=(hero?885:w*.44)+i*15,y=(hero?62:88)+rand()*20-i*4;
    c.strokeStyle=dark;c.lineWidth=1.5;c.beginPath();c.moveTo(x-6,y-3);c.quadraticCurveTo(x-2,y-3,x,y);c.quadraticCurveTo(x+2,y-5,x+7,y-6);c.stroke()
  }
  const start=w-(hero?304:157);
  ridge([[start,381],[w-124,329],[w,296]],382,dark,.32,15);
  for(let i=0;i<32;i++){const k=rand();pine(start+(w-start)*k,390-k*75,(hero?159:89)*k*(.2+rand()),dark)}
  if(!hero)for(let i=0;i<18;i++)pine(rand()*120,390,rand()*137+30,dark);
  if(hero){
   const mist=c.createLinearGradient(0,0,w,0);
   mist.addColorStop(0,'#f6f1e2');mist.addColorStop(.31,'#f6f1e2fc');mist.addColorStop(.46,'#f6f1e2cc');mist.addColorStop(.64,'#f6f1e200');
   c.fillStyle=mist;c.fillRect(0,0,w,h)
  }
  const im=c.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<im.data.length;i+=4){const v=(rand()-.5)*13;for(let j=0;j<3;j++)im.data[i+j]+=v}
  c.putImageData(im,0,0)
 }
 window.landscape=n=>{
   if(!paintings.has(n)){const el=document.createElement('canvas');paint(el,n);paintings.set(n,el.toDataURL('image/jpeg',.9))}
   return paintings.get(n)
 };
 paint(document.getElementById('view'),0)
})();
