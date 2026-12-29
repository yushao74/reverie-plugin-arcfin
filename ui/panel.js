const $=q=>document.querySelector(q),cv=$('canvas'),c=cv.getContext('2d'),sin=Math.sin,cos=Math.cos,pi=Math.PI,cl=x=>Math.min(1,Math.max(0,x)),mix=(a,b,t)=>a+(b-a)*t,step=(t,a,b)=>cl((t-a)/(b-a)),smooth=(t,a,b)=>{let x=step(t,a,b);return x*x*(3-2*x)},out=(t,a,b)=>1-(1-step(t,a,b))**4
const W='#f7f5ee',K='#07080b',B='#2546ff',Y='#ffe23d',R='#f0262d',PAPER='#ece9df',O='#ff7a1f'
const SANS='"Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC",system-ui,sans-serif',SERIF='"Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC",serif',MONO='"Roboto Mono","DejaVu Sans Mono",monospace'
function box(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
function dot(x,y,r,f){c.fillStyle=f;c.beginPath();c.arc(x,y,r,0,2*pi);c.fill()}
function ring(x,y,r,col,w,a=0,b=2*pi){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.arc(x,y,r,a,b);c.stroke()}
function poly(p,col){c.fillStyle=col;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill()}
function line(p,col,w,dash){c.strokeStyle=col;c.lineWidth=w;c.setLineDash(dash||[]);c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.stroke();c.setLineDash([])}
function at(x,y,a,s,h,fn){c.save();c.translate(x,y);c.rotate(a);c.scale(s,h);fn();c.restore()}
function say(str,x,y,z,col,font=SANS,align='left',weight=900){c.fillStyle=col;c.font=weight+' '+z+'px '+font;c.textAlign=align;c.textBaseline='middle';c.fillText(str,x,y);c.textAlign='left';c.textBaseline='alphabetic'}
function star(x,y,r1,r2,n,col,rot=0){let p=[];for(let i=0;i<n*2;i++){let a=rot+i*pi/n,r=i%2?r2:r1*(1-.14*(i%4>1));p.push(x+r*cos(a),y+r*sin(a))}poly(p,col)}
function dots(x,y,w,h,gap,col,fade){for(let j=0;j*gap<h;j++)for(let k=0;k*gap<w;k++){let r=gap*.34*(1-fade*(k*gap/w));if(r>.6)dot(x+k*gap+(j%2)*gap/2,y+j*gap,r,col)}}
// 鲨鱼：尾部摆动幅度大于头部；身体颜色随场景换
function shark(x,y,a,z,phase,power=1,jaw=0,rest=false,body=K,belly=W,outline=0){
at(x,y,a,z,rest?-z:z,()=>{
const bend=u=>power*(Math.max(0,95-u)/265)**2*(29*sin(phase+u*.016)+6*sin(phase*1.57+u*.012))
function contour(pts,col){let p=new Path2D();for(let i=0;i<pts.length;i++){let A=pts[i],D=pts[(i+1)%pts.length],n=Math.ceil(Math.abs(D[0]-A[0])/6)+1;for(let j=0;j<n;j++){let u=mix(A[0],D[0],j/n);p.lineTo(u,mix(A[1],D[1],j/n)+bend(u))}}p.closePath()
if(outline&&col!==null){c.setLineDash([11,9]);c.lineWidth=3.6/z;c.strokeStyle=body;c.stroke(p);c.setLineDash([])}else{c.fillStyle=col;c.fill(p)}}
contour([[-105,-6],[-136,-26],[-173,-54],[-150,-13],[-146,0],[-154,15],[-170,33],[-142,23],[-105,6]],body)
contour([[-35,-16],[-10,-38],[10,-51],[4,-36],[5,-19]],body)
let gap=jaw*25
contour([[-119,-5],[-81,-11],[-22,-21],[34,-26],[77,-25],[106,-21],[137,-11],[151,-4],[137,2],[130,0],[126,5],[120,1],[115,6],[110,3],[103,7],[94,6],[86,9],[104,10+gap*.45],[110,8+gap*.61],[116,11+gap*.7],[121,8+gap*.78],[128,10+gap*.88],[137,7+gap],[129,13+gap],[102,19+gap*.78],[61,23+gap*.16],[25,21],[-46,14],[-115,6]],body)
if(!outline)contour([[-89,5],[-37,4],[31,6],[69,1],[107,-5],[143,-4],[136,0],[130,-2],[116,0],[88,6],[74,10],[106,13+gap*.66],[130,10+gap],[119,13+gap*.91],[86,19+gap*.48],[50,20],[14,17],[-38,11]],belly)
contour([[32,-1],[14,23],[-6,36],[-33,45],[-13,22],[-7,8]],body)
if(!outline){contour([[73,16],[84,33],[87,13]],body)
for(let j=0;j<3;j++)line([45+5*j,-14,43+5*j,-5,50+5*j,4],belly,1.6)
if(rest)line([96,-11,102,-7,108,-11],belly,2.6);else poly([96,-13,109,-12,99,-14.5+5],belly)}
})}

// ── 待机：一页留白和一个句号 ──
function idle(t){
box(0,0,960,512,PAPER)
ring(348,262,188,K,46,-.35,pi*1.62)
ring(348,262,188,K,17,pi*1.62,pi*1.93)
let a=t*.45+.6,x=348+54*cos(a),y=262+54*sin(a)
shark(x,y,a+pi/2,.72,t*2.6,.8)
;['旁','观','者'].forEach((s,i)=>say(s,826,108+i*104,94,K,SERIF,'center'))
line([742,52,742,460],K,2)
box(596,400,116,58,R);say('待机',654,430,42,W,SERIF,'center')
}
// ── 巡游：一条中心线，拼贴字 ──
function swim(t){
let p=out(t,0,.55)
box(0,0,960,512,B)
dots(560,14,400,190,30,'#10228f',.95)
for(let j=0;j<9;j++){let x=1100-((t*(260+j%3*120)+j*173)%1240),y=24+j*56;box(x,y,70+j%3*55,7,j%2?K:'#6f87ff')}
let dx=-1000*(1-p)
poly([dx-20,372,dx+980,62,dx+980,268,dx-20,520],K)
poly([dx-20,388,dx+980,96,dx+980,236,dx-20,498],W)
let sx=((t*105+430)%1340)-190,sy=443-sx*.292
shark(sx,sy,-.29,1.3,t*7,1)
;[['巡',K,W,-.13],['游',W,K,.09],['中',Y,K,-.07]].forEach((q,i)=>{let f=out(t,.08*i,.45+.08*i)
at(92+i*128,108-(i===1?14:0)-260*(1-f),q[3],1,1,()=>{box(-58,-62,116,124,'#00000055');box(-64,-70,116,124,q[1]);say(q[0],-6,-6,92,q[2],SANS,'center')})})
poly([1000-440*p,512,960,330,960,512],K)
at(770,450,-.05,1,1,()=>say('SWIM',0,0,104,W,SANS,'center','italic 900'))
box(612,500,348*p,12,Y)
}
// ── 潜水：纵向深度仪 ──
function dive(t){
let d=12+36*smooth(t,0,5)+2.5*sin(t*.9)
;[['#bfe4e6',0],['#5fa9bd',96],['#1f5978',200],['#0c2a47',310],['#05101f',420]].forEach((q,i)=>{let p=new Path2D();p.moveTo(0,512);for(let x=0;x<=960;x+=24)p.lineTo(x,q[1]+(i?10*sin(x/90+t*(.9-i*.13)+i*2):0));p.lineTo(960,512);c.fillStyle=q[0];c.fill(p)})
box(0,0,188,512,'#081420')
let off=(d*16)%40
for(let j=-1;j<14;j++){let y=j*40-off,n=Math.round((d*16-off)/40)+j,big=n%5===0;box(big?86:136,y,big?102:52,big?6:3,big?O:'#8fb4c4');if(big)say(String(Math.max(0,n*2)).padStart(2,'0'),16,y,42,W,MONO)}
poly([188,238,226,256,188,274],O);box(0,254,188,4,O)
for(let j=0;j<3;j++){let r=((t*55+j*95)%290)+30;c.globalAlpha=cl(1-r/320);ring(445,270,r,'#c7f3f0',3);c.globalAlpha=1}
for(let j=0;j<12;j++){let y=540-((t*(60+j%4*22)+j*97)%600);ring(445+70*sin(j*4.1)+9*sin(t*2+j),y,5+j%4*3,'#eafcff',3)}
shark(445+12*sin(t),238+22*sin(t*.8),pi/2+.1*cos(t),1.18,t*4.2,.75,0,false,K,'#bfe4e6')
say(String(Math.round(d)).padStart(3,'0'),905,330,176,W,MONO,'right')
say('m',914,372,52,O,MONO)
box(668,434,270,62,O);say('潜水',692,466,46,K);say('DIVE',916,466,36,K,MONO,'right')
line([636,40,930,40,930,112],'#0c2a47',5);say('下潜中',916,78,42,'#0c2a47',SANS,'right')
}
// ── 捕猎：两格漫画，命中后整页结算 ──
function hunt(t){
let hit=impactAt?(performance.now()-impactAt)/1000:99
if(hit<2.4){caught(hit);return}
let p=out(t,0,.4)
box(0,0,960,512,K)
c.save();c.beginPath();c.moveTo(0,0);c.lineTo(960,0);c.lineTo(960,126);c.lineTo(0,196);c.closePath();c.clip()
box(0,0,960,200,Y)
for(let j=0;j<14;j++)line([0,j*17,250-j%3*40,j*17+4],K,3+j%3)
let lx=560+10*sin(t*3.1)
at(480,88,-.04,p,p,()=>{poly([-190,6,-60,-44,110,-36,196,-6,80,44,-70,42],K);poly([-150,6,-50,-27,92,-22,152,-2,66,28,-56,28],W);dot(lx-540,1,31,R);dot(lx-540,1,13,K);dot(lx-553,-10,7,W);poly([-214,-46,30,-74,226,-46,224,-26,30,-52,-200,-18],K)})
say('盯——',900,62,72,K,SANS,'right')
c.restore()
c.save();c.beginPath();c.moveTo(0,212);c.lineTo(960,142);c.lineTo(960,512);c.lineTo(0,512);c.closePath();c.clip()
box(0,130,960,390,R)
for(let j=0;j<44;j++){let a=j*pi/22+(Math.floor(t*11)%2)*.035,r=190+(j*47)%110;poly([760+1100*cos(a),335+1100*sin(a),760+r*cos(a+.006),335+r*sin(a+.006),760+1100*cos(a+.045),335+1100*sin(a+.045)],j%3?'#8d0f19':K)}
let lunge=(t*1.15)%1
for(let j=0;j<3;j++){let fx=740+j*66+20*sin(t*9+j*2),fy=300+j*46-(j===1?34:0)+12*sin(t*7+j);at(fx,fy,-.15*j+.1*sin(t*9+j),1.7-j*.2,1.7-j*.2,()=>{poly([-28,0,-8,-14,18,-8,26,0,18,8,-8,14],W);poly([20,0,42,-15,36,0,42,15],W);dot(-13,-3,3.6,K)})}
shark(318+86*smooth(lunge,0,.7)-500*(1-p),372-20*smooth(lunge,0,.7),-.09,1.7,t*9,1.1,.35+.65*smooth(lunge,.2,.65))
c.restore()
line([0,204,960,134],W,16)
at(822,450,-.09,1,1,()=>{box(-132,-48,264,96,K);box(-124,-40,248,80,W);say('捕猎',0,3,62,K,SANS,'center')})
}
function caught(h){
let p=out(h,0,.22),flip=h<.14
box(0,0,960,512,flip?W:R)
for(let j=0;j<30;j++){let a=j*pi/15+h*.25;poly([480,256,480+900*cos(a),256+900*sin(a),480+900*cos(a+.09),256+900*sin(a+.09)],flip?K:'#b8111c')}
star(480,240,380*p,214*p,13,K,h*.3);star(480,240,330*p,182*p,13,W,h*.3+.05)
at(480,226,-.11,1+1.4*(1-p),1+1.4*(1-p),()=>{say('叼到！',7,8,164,R,SANS,'center');say('叼到！',0,0,164,K,SANS,'center')})
let q=out(h,.3,.65)
poly([960-520*q,404,960,388,960,494,960-548*q,510],K);say('小鱼 +1',944-520*q+40,450,58,Y)
shark(180*p-20,418,-.2,.82,h*12,.8,.15,false,K,W)
}
// ── 睡眠：夹着拍立得的观测档案 ──
function sleep(t){
box(0,0,960,512,'#d9cfb8')
for(let k=58;k<512;k+=46)box(0,k,960,2,'#bdb093')
box(92,0,3,512,'#c4554a')
at(370,268,-.055+.006*sin(t*.8),1,1,()=>{
box(-268,-204,560,436,'#00000030');box(-280,-218,560,436,'#fbf9f2')
box(-254,-194,508,330,'#111d38')
c.save();c.beginPath();c.rect(-254,-194,508,330);c.clip()
dot(160,-112,50,'#f1e7b6');dot(184,-130,46,'#111d38')
for(let j=0;j<14;j++)dot(-230+(j*137)%470,-176+(j*53)%130,2.4+(j%3),'#fbf9f2')
let br=sin(t*1.1)
poly([-254,100+4*br,-90,62,70,96-4*br,254,70,254,136,-254,136],'#27406b')
shark(2,48+6*br,pi+.05,1.28,t*.9,.18,0,true,'#05070d','#d9e2f2')
for(let j=0;j<3;j++){let q=(t*.32+j/3)%1;c.globalAlpha=sin(q*pi);say('z',-72+q*90+12*sin(q*7),-6-q*150,38+q*42,'#fbf9f2',SERIF,'center');c.globalAlpha=1}
c.restore()
say('弧鲨 · 睡着了',0,178,46,'#2a2620',SERIF,'center')
at(-6,-216,.06,1,1,()=>{c.globalAlpha=.82;box(-88,-24,176,48,'#c9a66b');c.globalAlpha=1})})
;['休','眠'].forEach((s,i)=>say(s,812,116+i*132,124,'#221f1a',SERIF,'center'))
box(722,338,180,4,'#221f1a')
at(808,424,-.22,1,1,()=>{ring(0,0,66,'#b8332c',8);ring(0,0,53,'#b8332c',3);say('勿扰',0,2,46,'#b8332c',SERIF,'center')})
}
// ── 被擦掉：绘画软件的透明底 ──
function erased(t,sec){
box(0,0,960,512,'#ffffff')
for(let y=0;y<8;y++)for(let x=0;x<15;x++)if((x+y)%2)box(x*64,y*64,64,64,'#d8d8dc')
c.lineCap='round';line([150,330,262,150],'#ffffffcc',40);line([356,318,452,168],'#ffffffcc',30);c.lineCap='butt'
shark(330,226,-.12,1.55,1.2,.7,.2,false,'#3b3e49',W,1)
for(let j=0;j<11;j++){let x=96+(j*83)%500,y=336+(j*31)%52;at(x,y,j*1.7,1,1,()=>{ring(0,0,10,'#e98a96',8,0,pi*1.25)})}
box(34,34,330,76,K);say('图层已清除',58,73,50,W)
box(34,410,892,76,K)
say(sec?'复活倒计时':'可以复活了',60,449,48,W)
say(sec?'00:'+String(sec).padStart(2,'0'):'↗',902,449,62,Y,MONO,'right')
at(770,200,.13,1,1,()=>{box(-112,-70,236,156,'#00000033');box(-124,-82,236,156,'#f27d8e');box(-124,-82,86,156,'#3d63c9');say('橡皮',38,-4,50,W,SANS,'center')})
}
// ── 广告：电视购物 ──
function advert(t,elapsed,n){
box(0,0,960,512,Y)
for(let j=0;j<24;j++){let a=j*pi/12+t*.22;poly([330,240,330+900*cos(a),240+900*sin(a),330+900*cos(a+.13),240+900*sin(a+.13)],'#ffc61a')}
shark(318+26*sin(t*1.6),226+10*sin(t*2),-.17,1.62,4*t,.85,n===2?0:.55)
at(176,70,-.08,1,1,()=>{box(-156,-48,312,96,R);say('防水鲨鱼',0,3,62,W,SANS,'center')})
at(786,154,.1*sin(t*4),1,1,()=>{star(0,0,160,128,16,R,t*.5);say('现在只要',0,-48,38,W,SANS,'center');say('0元',0,30,96,Y,SANS,'center')})
box(0,450,960,62,K);box(22,468,916*cl(elapsed/6000),26,W)
}
// ── 场景切换：每种状态有自己的入场 ──
function curtain(k,p){
let e=1-(1-p)**3
if(k==='swim'){let x=1500*e;poly([x-200,0,x+1300,0,x+1100,512,x-400,512],W);poly([x-60,0,x+1300,0,x+1100,512,x-260,512],K)}
else if(k==='dive'){let y=600*e;let q=new Path2D();q.moveTo(0,512);for(let x=0;x<=960;x+=40)q.lineTo(x,y+22*sin(x/70+p*14));q.lineTo(960,512);c.fillStyle='#0c2a47';c.fill(q)}
else if(k==='hunt'){let d=330*e,a=[0,-d,960,-d],b=[0,512+d,960,512+d];for(let x=960;x>=0;x-=80){a.push(x,256-d+(x%160?52:-20));b.push(x,256+d+(x%160?52:-20))}poly(a,K);poly(b,K)}
else if(k==='sleep'){let y=-560*e;box(0,y,960,512,'#fbf9f2');box(0,y+512,960,18,'#00000033')}
else if(k==='dead'){let x=1080*e;box(x,0,1000,512,PAPER);box(x-44,0,44,512,'#f27d8e')}
else{let r=640*e,q=new Path2D();q.rect(0,0,960,512);q.arc(480,256,r,0,2*pi);c.fillStyle=K;c.fill(q,'evenodd')}
}
function frameArt(k,t,sec){
if(k==='swim')swim(t);else if(k==='dive')dive(t);else if(k==='hunt')hunt(t);else if(k==='sleep')sleep(t);else if(k==='dead')erased(t,sec);else idle(t)
}
const low=matchMedia('(prefers-reduced-motion: reduce)'),panes=['front','prefs','try']
const LABEL={idle:'待机',swim:'巡游',dive:'潜水',hunt:'捕猎',sleep:'睡眠',dead:'被擦掉了',ad:'离线广告'}
let scene='',turnAt=0
function setScene(k){
  if(k===scene)return
  turnAt=scene&&k!=='ad'&&!low.matches?performance.now():0
  scene=k;$('main').dataset.scene=k
}
function turnP(){let p=(performance.now()-turnAt)/520;if(!turnAt||p>=1){turnAt=0;return 1}return p}
let current={},index=0,begin=performance.now(),impactAt=0,page='front',busy=false,reading=false,timer,alarm,frame=0,online=false
function selectPage(v){
  panes.forEach(id=>$('#'+id).hidden=id!==v)
  page=v;animate(true)
}
let adTimer21, retry21=0
function paintAd21(){
  clearTimeout(adTimer21)
  if(!current.dead19||!current.ad19||document.hidden)return
  let elapsed=Math.max(0,Date.now()-current.ad19),n=Math.min(2,Math.floor(elapsed/2000))
  let t=low.matches?0:elapsed*.001
  c.setTransform(cv.width/960,0,0,cv.height/512,0,0)
  advert(t,elapsed,n)
  let done=elapsed>=6000
  $('#caption').textContent=done?'鲨鱼正在回来…':['防水鲨鱼，泡一天都行。','那……防橡皮吗？','……这段剪掉。'][n]
  $('#mainText').textContent=done?'恢复巡游':'停止 · '+Math.ceil((6000-elapsed)/1000)+' 秒'
  $('#main').dataset.go=done?'finish21':'cancel21'
  if(!done)adTimer21=setTimeout(paintAd21,low.matches?200:66)
  else if(elapsed>=8600)$('#caption').textContent='点「恢复巡游」重试'
  else adTimer21=setTimeout(paintAd21,300)
}
async function resume21(stamp){
  if(!stamp||Date.now()-stamp<6000)return
  await invoke('jobs.afterScript',{entry:'tick',delayMs:45,args:{reel19:stamp}})
}

function animate(force){
  clearTimeout(timer)
  if(document.hidden||page!=='front')return
  let spot=!!(current.dead19&&current.ad19)
  setScene(current.dead19?(spot?'ad':'dead'):online?['swim','dive','hunt','sleep'][index]:'idle')
  $('#caption').hidden=!spot
  if(spot){paintAd21();return}
  clearTimeout(adTimer21)
  let now=performance.now(),t=low.matches||!online?1.35:(now-begin)/1000
  let p=turnP()
  if(force||p<1||turnAt===0&&(online||current.dead19)&&!low.matches){
    c.setTransform(cv.width/960,0,0,cv.height/512,0,0)
    let sec=current.dead19?Math.max(0,Math.ceil((current.dead19-Date.now())/1000)):0
    frameArt(scene,t,sec)
    if(p<1)curtain(scene,p)
  }
  if(p<1)timer=setTimeout(animate,32,true)
  else if(online&&!low.matches)timer=setTimeout(animate,current.eco20?145:index===3?110:66)
}
let lastPanelState,lastError25=0
function update(d){
  let now=Date.now(),active=!!(d.id&&!d.pending25&&(now-d.beat<4000||d.still26)),i=active?d.scene20||0:0
  if(d.error25&&d.errorAt25!==lastError25&&now-d.errorAt25<12000){
    lastError25=d.errorAt25;note(d.error25,6500)
  }
  if(i!==index||d.id!==current.id||current.dead19!==d.dead19){index=i;begin=performance.now();impactAt=0}
  if(i===2&&d.hit20&&d.hit20!==current.hit20)impactAt=performance.now()
  // Heartbeat and movement updates do not change the controls.
  let signature=JSON.stringify([active,i,d.id,d.pending25,d.hit20,d.noPen,d.dead19,d.ad19,d.kao,d.pace20,d.quiet20,d.hunt20,d.eco20,d.alpha27])
  if(!d.dead19&&!d.pending25&&!current.pending25&&signature===lastPanelState){current=d;return}
  lastPanelState=signature
  online=active;current=d
  let key=$('#main'),wait=Math.max(0,Math.ceil((d.dead19-now)/1000)),ad=!!d.ad19
  key.disabled=!!wait||!!(d.pending25&&now-d.beat<4000)
  key.dataset.go=d.dead19?(ad?'cancel21':'revive19'):active?'hide':'show'
  $('#mainText').textContent=d.dead19?(ad?'停止广告':wait?wait+' 秒':'看广告复活'):active?'停止':key.disabled?'启动中…':'开始巡游'
  $('#state').textContent=active&&d.noPen&&!d.dead19?'笔迹不可用':LABEL[d.dead19?(ad?'ad':'dead'):active?['swim','dive','hunt','sleep'][i]:'idle']
  $('#state').classList.toggle('warn',!!(active&&d.noPen&&!d.dead19))
  for(let id of ['try','prefs'])$('[data-go="'+id+'"]').disabled=!!d.dead19
  if(d.dead19&&page!=='front')selectPage('front')
  function set(k,label,v){let el=$('[data-go="'+k+'"]');el.querySelector('em').textContent=label;el.dataset.v=v
    if(k!=='pace20'&&k!=='alpha27')el.setAttribute('aria-pressed',String(!!v))
  }
  let alpha=[100,75,50,30][d.alpha27||0]+'%'
  set('alpha27',alpha,1)
  $('.shade').style.setProperty('--fill',alpha)
  set('face',d.kao===false?'仅锯齿嘴':'自动',d.kao===false?0:1)
  set('pace20',['正常','慢','快'][d.pace20||0],[2,1,3][d.pace20||0])
  set('quiet20',d.quiet20?'关':'开',d.quiet20?0:1)
  set('hunt20',d.hunt20?'关':'开',d.hunt20?0:1)
  set('eco20',d.eco20?'开':'关',d.eco20?1:0)
  animate(true)
  if(d.dead19&&ad&&now-d.ad19>=6100&&now>retry21){
    retry21=now+1300
    resume21(d.ad19).catch(()=>{})
  }
}
function note(str,ms=1900){let n=$('#notice');n.textContent=str;n.hidden=false;clearTimeout(alarm);alarm=setTimeout(()=>n.hidden=true,ms)}
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function invoke(m,a){
  let h=window.reverie
  if(!h)throw Error('请在 ReveriePaint 中打开')
  for(let j=0;j<4;j++){
    let r=await(h.invokeAsync?h.invokeAsync(m,a):h.invoke(m,a))
    if(typeof r==='string')r=JSON.parse(r)
    if(r&&r.ok)return r.value
    if(!/busy/i.test(String(r&&r.error)))throw Error(r&&r.error||'调用失败')
    await delay(65+j*60)
  }
  throw Error('画布正忙，请重试')
}
async function launch25(action){
  let ticket25=Date.now()
  if(action==='show'||!online)$('#mainText').textContent='启动中…'
  try{
    for(let wait of (action==='show'?[310,550,850]:[180,290,470])){
      await invoke('jobs.afterScript',{entry:'tick',delayMs:55,args:{ui20:action,ticket25}})
      await delay(wait)
      let r=await invoke('store.get',{key:'swap16'})
      let d=JSON.parse((r&&typeof r==='object'?r.value:r)||'{}')||{}
      if(d.ticket25===ticket25||d.dead19||d.applied26===ticket25||d.next26&&d.next26.at===ticket25){update(d);return}
      if(document.hidden)return
    }
    note('巡游未启动，请等画布空闲后重试',4500)
  }finally{lastPanelState=null}
}
let epoch=0, pending=false
async function sync(){
  if(document.hidden)return
  if(reading){pending=true;return}
  let request=epoch
  reading=true
  try{
    let r=await invoke('store.get',{key:'swap16'})
    let d=JSON.parse((r&&typeof r==='object'?r.value:r)||'{}')||{}
    if(request===epoch&&d.id&&d.pose26&&!d.dead19&&!d.pending25&&Date.now()-d.beat>=4000){
      try{
        let layer=await invoke('overlay.get',{})
        if(request===epoch&&layer&&layer.commands>0){
          d.still26=true
          await invoke('jobs.afterScript',{entry:'tick',delayMs:60,args:{id:d.id,stale26:d.beat}})
        }
      }catch(ignore){}
    }
    if(request===epoch)update(d)
  }
  catch(e){if(!/正忙/.test(e.message))note(e.message)}
  finally{reading=false;if(pending){pending=false;sync()}}
}
$('main').onclick=async e=>{
  let btn=e.target.closest('[data-go]'),key=btn&&btn.dataset.go;if(!key||btn.disabled)return
  if(panes.includes(key)){selectPage(key);return}
  if(busy)return
  epoch++
  busy=true
  try{
    if(key==='show'||btn.closest('#try')){
      if(page==='try')selectPage('front')
      await launch25(key);return
    }
    if(key==='finish21')await resume21(current.ad19)
    else await invoke('jobs.afterScript',{entry:'tick',delayMs:25,args:key==='cancel21'?{cancel21:current.ad19}:{ui20:key}})
    if(page==='try'&&btn.closest('#try'))selectPage('front')
    await delay(190);await sync()
  }catch(e){note(e.message,5000)}finally{busy=false;if(key==='show')sync()}
}
document.addEventListener('visibilitychange',()=>{animate(true);if(!document.hidden)sync()})
if(low.addEventListener)low.addEventListener('change',()=>animate(true))
update({});sync()
setInterval(()=>{if(!document.hidden&&!busy)sync()},900)
