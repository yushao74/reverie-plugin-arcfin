function call(method, args) {
  var r = JSON.parse(host.invoke(method, args || {}));
  if (!r.ok) throw new Error(method + ": " + r.error);
  return r.value;
}

// 屏幕坐标 -> 文档坐标，这样鲨鱼看起来钉在屏幕上
function mapper() {
  var v = call("view.get");
  var a = -v.rotationDeg * Math.PI / 180, s = v.docToScreenScale;
  var cx = v.viewportWidth / 2 + v.panX, cy = v.viewportHeight / 2 + v.panY;
  var ca=Math.cos(a),sa=Math.sin(a);
  return {
    v: v, s: s,
    pt: function (x, y) {
      var dx = x - cx, dy = y - cy;
      var rx = (dx * ca - dy * sa) / s, ry = (dx * sa + dy * ca) / s;
      return [(v.flipX ? -rx : rx) + v.docWidth / 2, (v.flipY ? -ry : ry) + v.docHeight / 2];
    }
  };
}

function route(w,h,d) {
  var pad=38*d, a=w-2*pad, b=h-2*pad;
  var r=Math.min(96*d,a/2,b/2), x=a-2*r,y=b-2*r;
  var q=Math.PI*r/2, len=2*(x+y)+4*q;
  return {len:len, at:function(s){
    s=((s%len)+len)%len;
    var x0=pad+r,y0=pad+r;
    for(var j=0;j<4;j++){
      var l=j%2?y:x, t=j*Math.PI/2, c=Math.cos(t),sn=Math.sin(t);
      var u=x0+(j===1||j===2?x:0),v=y0+(j>=2?y:0);
      if(s<l) return [u+r*sn+s*c,v-r*c+s*sn,-sn,c];
      s-=l;
      if(s<q){ t+=s/r; return [u+l*c+r*Math.sin(t),v+l*sn-r*Math.cos(t),-Math.sin(t),Math.cos(t)]; }
      s-=q;
    }
    return [x0,pad,0,1];
  }};
}
// Reconstruct motion from a session seed, without storage writes per frame.
function smooth(x){x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);}
// Position along a continuous lane. Retain the last bend until the tail clears it.
function motion(time,seed,len,demo){
  var pos=37,dir=1,phase=0,last=null,R=36,arc=Math.PI*R;
  function random(){seed=seed*16807%2147483647;return seed/2147483647;}
  function pose(x,p,amp,depth){
    return {x:x,phase:p,amp:amp,dir:dir,depth:depth,bend:last};
  }
  var prev=-1;
  for(var i=0;;i++){
    var preview=demo&&i<4,span=preview?3:13+random()*14;
    var u=Math.min(time/span,1),a=2*Math.PI*u;
    var dist=22*span*(u+.027*(1-Math.cos(a))+.006*(1-Math.cos(3*a)));
    var dp=3.55*span*(u+.018*(1-Math.cos(a))+.003*(1-Math.cos(3*a)));
    if(time<span)return pose(pos+dir*dist,phase+dp,1,0);
    time-=span;pos+=dir*dist;phase+=dp;
    var r=random(),kind=preview?i:(r<.43?0:r<.66?1:r<.86?2:3);
    if(kind===prev&&!preview)kind=(kind+1)%4;
    prev=kind;
    var dur=[6,4.6,3,9][kind],t=Math.min(dur,time),v=t/dur;
    var delta=22*t,beat=3.55*t,amp=1,depth=0;
    if(kind===0){
      // Thrust dies before speed; the next beat starts before the push.
      var k=Math.min(1,t/2.4),j=Math.max(0,(t-4.2)/1.8);
      delta=3*t+19*(2.4*(k-k*k*k+.5*k*k*k*k)+1.8*j*j*j*(1-.5*j));
      beat=1.15*t+2.4*(delta-3*t)/19;
      amp=1-.88*smooth(t/1.35)*(1-smooth((t-3.6)/1.55));
    }else if(kind===1){
      var s=22*t+(arc-22*dur)*(v-Math.sin(2*Math.PI*v)/(2*Math.PI));
      last={x:pos,dir:dir};
      beat+=1.7*(v-Math.sin(2*Math.PI*v)/(2*Math.PI));
      if(time<dur)return pose(pos+dir*s,phase+beat,1,0);
      dir=-dir;delta=0;
    }else if(kind===2){
      var push=v-Math.sin(2*Math.PI*v)/(2*Math.PI);
      delta+=39*push;beat+=3.4*push;
      amp+=.18*Math.pow(Math.sin(Math.PI*v),2);
    }else{
      var jump=len*(.23+.38*random());
      depth=smooth(t/3.35)*smooth((dur-t)/3.35);
      if(t>=4.5)delta+=jump;
    }
    if(time<dur)return pose(pos+dir*delta,phase+beat,amp,depth);
    pos+=dir*delta;phase+=beat;time-=dur;
  }
}
function clamp(x,a,b){return Math.max(a,Math.min(b,x));}
function distance(x,y){return Math.sqrt(x*x+y*y);}
function reset(s,w,h){
  s.w=w;s.h=h;s.x=105;s.y=55;s.a=0;s.speed=20;s.k=0;s.phase=0;
  s.amp=1;s.history=[];s.res=0;s.age=0;s.decide=0;s.goal=0;s.mood=0;
  s.banking=0;s.beatRate=3.3;s.targetTurn=0;s.escape=0;s.glide=0;s.depth=0;s.hide=0;
  for(var i=0;i<20;i++)s.history.push(0);
}
// Consecutive horizons share heading, curvature and a slowly drifting destination.
// Only the anonymous pause / focus averages survive a stopped tour.
function notice18(s,now){
  var m=s.mem||(s.mem={losses:0,wakes:0,meals:0}),h=s.habit,p=s.pen;
  if(!h)return;
  if(p&&p.when===now){
    if(m.end&&p.down){
      var gap=now-m.end;
      if(gap>0&&gap<30000)h.short=.85*h.short+.15*(gap<9000?1:0);
      if(gap>=30000){m.begin=now;m.counted=false;}
      m.end=0;
    }
    if(!m.begin)m.begin=now;
    if(!p.down){m.end=now;m.curious=Math.random()<.18;}
    if(!m.counted&&now-m.begin>=100000){m.counted=true;h.long=h.long*.8+.2;}
    m.quick=(m.last&&now-m.last<250)?Math.min(10,(m.quick||0)+1):0;
    m.last=now;
  }
  if(m.end&&m.begin&&now-m.end>=30000){
    if(!m.counted&&m.end-m.begin>5000)h.long*=.8;
    m.counted=false;m.begin=0;m.end=0;
  }
  if(m.search&&now-m.search>90000)m.search=0;
  if(m.lossAt&&now-m.lossAt>900000)m.losses=0;
  if(m.wakeAt&&now-m.wakeAt>600000)m.wakes=0;
  if(m.ate&&now-m.ate>300000)m.meals=0;
  if(m.pending&&now>m.pending.end)m.pending=null;
}
function remark18(s,now,line,delay,prob){
  s.mem.pending=Math.random()<prob?{text:line,at:now+delay,end:now+delay+11000}:null;
}
function ate18(s,now,found){
  var m=s.mem;
  m.changed=true;m.ate=now;m.meals=Math.min(3,m.meals+1);m.losses=0;m.lossAt=0;m.search=0;
  m.sated=now+180000+60000*(m.meals-1);
  m.drowsy=Math.random()<.25+.12*(m.meals-1)?now+12000:0;
  remark18(s,now,found?"找到了。":"吃不下了。",4100,found?1:.17);
  s.decide=0;
}
function loss18(s,now){
  var m=s.mem;
  m.changed=true;m.lossAt=now;m.losses++;s.goal=0;s.decide=0;
  m.turn=s.k>0?1:-1;
  if(m.losses>=3){m.search=now+24500;m.losses=0;}
  remark18(s,now,m.losses===1?"……刚才不算。":"那条鱼有问题。",8500,.29);
}
function alarm18(s,now){
  var m=s.mem;m.changed=true;m.wakeAt=now;m.wakes=Math.min(3,m.wakes+1);
  m.cornerX=s.bx;m.cornerY=s.by;
  if(m.wakes===2)m.retryNap=now+14500;
  if(m.wakes>=3)remark18(s,now,"你画你的。",2400,.5);
}
// Time envelopes in seconds. Rejoining ordinary cruise never snaps the speed.
function feel18(s,now,pen){
  var m=s.mem,L=m.lossAt?(now-m.lossAt)/1000:1e6,A=m.ate?(now-m.ate)/1000:1e6,
      U=m.wakeAt?(now-m.wakeAt)/1000:1e6;
  s.feel=-1;s.slow=0;s.flurry=0;s.seek=0;
  if(s.bed||s.nap||s.away||s.rising||s.school||s.faceDemo||s.play)return;
  if(U<12&&U<Math.min(A,L)){
    if(U>1.3&&U<2.95)s.flurry=smooth((U-1.3)/.25)*smooth((2.95-U)/.7);
    if(U>3&&U<3+1.3*m.wakes)s.feel=m.wakes===3?7:m.wakes===2?13:5;
    s.slow=.34*smooth((U-2)/3)*smooth((12-U)/5);
  }else if(L<60&&L<A){
    if(L<2){s.feel=4;s.slow=.85;}
    else if(L<8){s.seek=m.turn;s.feel=L<4.6?7:-1;}
    else {s.slow=.49*smooth((L-8)/3)*smooth((60-L)/35);if(L<14||L>21&&L<24)s.feel=8;}
    if(L>24&&L<26)s.flurry=Math.sin(Math.PI*(L-24)/2);
  }else if(A<110){
    s.slow=.38*smooth(A/3)*smooth((110-A)/55);
    if(A>1&&A<4)s.feel=9;
    else if(A>6&&A<9)s.feel=2;
  }
  if(pen){s.seek=0;s.feel=-1;s.flurry=0;}
  if(s.feel<0&&!pen&&!s.noPen&&s.lastPen&&m.end&&now-m.end>5100&&now-m.end<6900&&m.curious)s.feel=0;
}

function choose(s,pen){
  var w=s.w,h=s.h, best=1e9;
  for(var i=0;i<14;i++){
    var x=46+Math.random()*(w-92),y=46+Math.random()*(h-92);
    var edge=Math.min(x,w-x,y,h-y),range=distance(x-s.x,y-s.y);
    var cost=Math.abs(range-180)+Math.max(0,edge-s.rim)*2;
    if(!pen&&s.mem&&s.mem.curious&&s.lastPen&&s.mem.end&&s.last-s.mem.end<14000)cost+=.28*Math.abs(125-distance(x-s.lastPen.x,y-s.lastPen.y));
    if(pen)cost+=Math.max(0,155-distance(x-pen.x,y-pen.y))*3;
    if(cost<best){best=cost;s.tx=x;s.ty=y;}
  }
  s.goal=s.age+5+Math.random()*13;
}
// Test both arcs when approaching a corner; keep one committed turn until clear.
function arcRoom(s,sign){
  var a=s.a,x=s.x,y=s.y,k=s.k,low=1e6;
  for(var i=0;i<18;i++){
    k+=(sign*.029-k)*(1-Math.exp(-7.2*6/Math.max(10,s.speed)));
    a+=k*3;x+=6*Math.cos(a);y+=6*Math.sin(a);a+=k*3;
    low=Math.min(low,x,y,s.w-x,s.h-y);
  }
  return low;
}
function plan(s,pen){
  if(s.age>=s.mood){
    s.mood=s.age+15+Math.random()*69;
    s.pace=13+Math.random()*14;s.rim=54+Math.random()*40;
    s.lazy=Math.random()<.19;
    if(s.lazy)s.pace=3+Math.random()*6;
    s.wake=s.age+4+Math.random()*15;
  }
  if(s.bed){s.tx=s.bx;s.ty=s.by;}else if(s.age>=s.goal||distance(s.x-s.tx,s.y-s.ty)<44)choose(s,pen);
  var best=1e9,angle=s.a,short=Math.min(s.w,s.h);
  var threat=pen?distance(s.x-pen.x,s.y-pen.y):1e4;
  var near=Math.min(s.x,s.w-s.x,s.y,s.h-s.y);
  var urgency=threat<108+2*(s.mem.quick||0)||near<65;
  var drift=.35*Math.sin(s.age*.71)+.18*Math.sin(s.age*.33);
  for(var i=-5;i<=5;i++){
    var k=i*.0058,x=s.x,y=s.y,a=angle;
    var cost=Math.abs(s.k-k)*360+Math.abs(i)*1.25;
    for(var j=0;j<9;j++){
      a+=k*(j<5?9:2);
      x+=9*Math.cos(a);y+=9*Math.sin(a);
      var edge=Math.min(x,s.w-x,y,s.h-y);
      var c=Math.max(0,51-edge);
      cost+=c*c*3.2+Math.max(0,edge-Math.min(short*.295,s.rim))*(pen?.6:.25);
      if(pen){
        var sep=distance(x-pen.x,y-pen.y);
        cost+=Math.max(0,125+2*(s.mem.quick||0)-sep)*(pen.down?1.7:.85);
      }
    }
    cost+=.63*distance(x-s.tx,y-s.ty)-15*Math.cos(a-angle-drift);
    if(cost<best){best=cost;s.want=k;}
  }
  // Commit to the turn if the next turning circle would cross an edge.
  if(s.escape){
    var inward=Math.cos(s.a)*s.nx+Math.sin(s.a)*s.ny;
    if(inward>.36)s.escape=0;
  }
  if(!s.escape&&Math.min(s.x,s.w-s.x)<124&&Math.min(s.y,s.h-s.y)<124){
    var vx=s.x<s.w/2?1:-1,vy=s.y<s.h/2?1:-1;
    if(vx*Math.cos(s.a)<0&&vy*Math.sin(s.a)<0){
      var left=arcRoom(s,1),right=arcRoom(s,-1);
      if(Math.max(left,right)<49){
        s.escape=left>right?1:-1;
        s.nx=vx*.7071;s.ny=vy*.7071;
      }
    }
  }
  if(!s.escape){
    var walls=[[s.x,1,0],[s.w-s.x,-1,0],[s.y,0,1],[s.h-s.y,0,-1]];
    var least=0;
    for(var n=0;n<4;n++){
      var wall=walls[n],cross=Math.cos(s.a)*wall[2]-Math.sin(s.a)*wall[1];
      if(Math.cos(s.a)*wall[1]+Math.sin(s.a)*wall[2]>=0)continue;
      var approach=Math.max(0,-Math.cos(s.a)*wall[1]-Math.sin(s.a)*wall[2]);
      var slack=wall[0]-46-36*(1-Math.abs(cross))-Math.max(0,s.speed-18)*.37*approach;
      if(slack<least){
        least=slack;s.nx=wall[1];s.ny=wall[2];
        s.escape=Math.abs(cross)<.15?(s.want<0?-1:1):(cross<0?-1:1);
      }
    }
  }
  if(s.escape){
    if(near<105&&Math.min(s.x,s.w-s.x)<115&&Math.min(s.y,s.h-s.y)<115){
      var room=arcRoom(s,s.escape),other=arcRoom(s,-s.escape);
      if(room<39&&other>room+7)s.escape=-s.escape;
    }
    s.want=s.escape*.029;
  }
  s.target=threat<105?34:near<48?15:s.pace*(1+.13*Math.sin(.53*s.age)+.09*Math.sin(.23*s.age));
  if(!urgency&&s.age>s.wake){
    s.glide=s.age+2.5+Math.random()*4;s.wake=s.age+16+Math.random()*65;
  }
  s.coast=!urgency&&s.age<s.glide;
  if(!urgency&&!s.escape&&!s.school&&!s.bed&&!s.rising){
    if(s.seek){s.want=s.seek*.026;s.target=18;s.coast=false;}
    else if(s.slow>.01){s.target=Math.max(3,s.target*(1-s.slow));}
  }
  // Detect a nearly complete loop in a small area. Leave on a tangent toward open water.
  if(pen||s.school||s.bed||s.rising||s.swim26||s.seek){
    s.track27=null;s.leave27=0;
  }else{
    var trail=s.track27||(s.track27=[]);
    if(!trail.length||s.age-trail[trail.length-1][0]>.65)trail.push([s.age,s.x,s.y,s.a]);
    while(trail.length&&s.age-trail[0][0]>19)trail.shift();
    if(!s.leave27){
      for(var j27=0;j27<trail.length;j27++){
        var p27=trail[j27];
        if(Math.abs(s.a-p27[3])>4.65&&distance(s.x-p27[1],s.y-p27[2])<70){
          s.leave27=s.age+8;trail.length=0;
          s.tx=s.w*(s.x<s.w/2?.72:.28);s.ty=s.h*(s.y<s.h/2?.69:.31);s.goal=s.leave27;
          break;
        }
      }
    }
    if(s.leave27){
      if(s.age>=s.leave27||distance(s.x-s.tx,s.y-s.ty)<45)s.leave27=0;
      else if(!s.escape&&near>64){
        s.want=clamp(wrap(Math.atan2(s.ty-s.y,s.tx-s.x)-s.a)/52,-.024,.024);
        s.coast=false;s.target=Math.max(s.target,18);
      }
    }
  }
  s.decide=s.age+(s.school||urgency?.115:.21);
}
// The state travels with the scheduled job, never in the drawing or the file.
function sleepCycle(s,now,pen,rotation){
  var dt=clamp((now-s.last)/1000,0,1),fresh=s.pen&&s.pen.when===now;
  if(s.energy==null){s.energy=88;s.restBase=now;s.sleepAfter=300000+Math.random()*180000;}
  var night=new Date(now).getHours()<6;
  var delta=s.rot==null?0:Math.abs(wrap((rotation-s.rot)*Math.PI/180));
  s.rot=rotation;s.spin=(s.spin||0)*Math.exp(-dt*1.25)+delta;
  s.energy=clamp(s.energy+dt*(s.nap?100/s.duration:s.school?-.95:s.away?.06:s.coast?.045:-.046),0,100);
  if(s.mem.drowsy&&now>=s.mem.drowsy){
    if(!pen&&!s.away&&!s.nap&&!s.school&&now-s.mem.drowsy<3000)s.full=now+36000;
    s.mem.drowsy=0;
  }
  if(fresh||s.away||s.rising)s.restBase=now;
  var idle=now-s.restBase;
  var near=1e6;
  if(pen&&(fresh||pen.down)){
    var x=s.x,y=s.y;
    for(var i=0;i<18;i++){
      near=Math.min(near,distance(x-pen.x,y-pen.y));
      x-=4*Math.cos(s.history[i]);y-=4*Math.sin(s.history[i]);
    }
  }
  if(s.nap){
    if(near<95&&fresh)s.peek=now;
    var alarm=near<40||s.spin>1.65;
    if(alarm||now-s.nap>=s.duration*1000||s.away||s.noPen){
      if(alarm)alarm18(s,now);
      // Preserve the amount already curled, even if disturbed while settling.
      s.wakeFrom=s.sleep==null?1:s.sleep;
      s.nap=0;s.waking=now;s.startled=alarm;s.dream=0;s.peek=0;s.play=false;
      s.restBase=now;s.full=0;s.sleepAfter=300000+Math.random()*200000;
      s.retry=now+90000;s.due=0;s.decide=0;s.goal=0;
    }
  }
  var want=s.play||idle>=(night?.82:1)*s.sleepAfter||s.energy<14||now<s.full;
  if(s.away||s.rising||s.school||s.noPen||s.nap||now<s.retry||pen)want=false;
  if(s.mem.retryNap&&now>=s.mem.retryNap){
    if(!pen&&!s.away&&!s.school&&!s.nap&&!s.rising&&!s.noPen&&now-s.mem.retryNap<60000){
      s.retry=0;s.full=now+38000;want=true;s.mem.retryNap=0;
    }else if(now-s.mem.retryNap>=60000)s.mem.retryNap=0;
  }
  if(want&&!s.bed){
    s.bed=now;
    var best=1e9;
    for(var i=0;i<4;i++){
      var x=i%2?s.w-62:62,y=i<2?58:s.h-58;
      var score=distance(x-s.x,y-s.y);
      if(s.mem.wakes>=2&&s.mem.cornerX!=null&&distance(x-s.mem.cornerX,y-s.mem.cornerY)<45)score+=s.w+s.h;
      if(s.lastPen)score+=Math.max(0,175-distance(s.lastPen.x-x,s.lastPen.y-y))*2;
      if(score<best){best=score;s.bx=x;s.by=y;}
    }
    s.decide=0;
  }
  if(pen)s.lastPen=pen;
  if(!want){s.bed=0;if(pen)s.play=false;}
  if(s.bed){
    var travel=now-s.bed;
    if((s.play&&travel>3100)||(!s.play&&((travel>3900&&distance(s.x-s.bx,s.y-s.by)<54)||travel>28000))){
      s.nap=now;s.bed=0;s.duration=s.play?8:120+Math.random()*780;
      s.dream=now+(s.play?3500:28000+Math.random()*64000);
      s.curl=s.play?.95:[.14,.45,1.06][Math.floor(Math.random()*3)];
      s.curl*=Math.sin(s.a)*(s.w/2-s.x)-Math.cos(s.a)*(s.h/2-s.y)>0?1:-1;
    }
  }
  var asleep=s.nap?smooth((now-s.nap)/1700):0;
  var wake=s.waking?(now-s.waking)/1000:99;
  if(wake<2)asleep=(s.wakeFrom==null?1:s.wakeFrom)*(1-smooth(wake/(s.startled?.76:1.85)));
  s.sleep=asleep;
  s.shock=s.startled&&wake<1.85?1-smooth((wake-.25)/1.6):0;
  s.stretch=!s.startled&&wake<2.8?Math.pow(Math.sin(wake*Math.PI/2.8),2):0;
  s.look=s.nap&&s.peek?1-smooth((now-s.peek-450)/650):0;
  s.yawn=s.bed?Math.pow(Math.sin(Math.PI*clamp((now-s.bed-300)/2550,0,1)),2):0;
  s.droop=s.bed?.64*smooth((now-s.bed)/2400):(!s.nap&&idle>180000&&want===false&&!s.school?.42*(.5+.5*Math.sin(s.age*.94)):0);
  s.twitch=0;
  if(s.nap&&now>s.dream){
    var time=(now-s.dream)/1000;
    if(time<1.4)s.twitch=Math.pow(Math.sin(Math.PI*time/1.4),2);
    else s.dream=now+35000+Math.random()*78000;
  }
}
function gate(s,now){
  if(s.bed||s.nap||s.noPen||s.demo||s.rising||s.away||(s.pen&&(s.pen.down||s.pen.when===now))){
    if(s.school){s.school=null;s.decide=0;s.coast=false;}
    s.ask=false;s.due=0;return;
  }
  if(!s.ask&&(s.noHunt20||now<s.mem.sated)&&!s.school)return;
  if(!s.due)s.due=now+45000+Math.random()*30000;
  if(s.school||(!s.ask&&now<s.due))return;
  s.ask=false;s.due=now+185000+Math.random()*165000;
  var F=[],best=-1e6,a=s.a;
  for(var j=-9;j<=9;j++){
    var angle=s.a+j*.32,X=s.x+121*Math.cos(angle),Y=s.y+121*Math.sin(angle);
    var score=Math.min(X,s.w-X,Y,s.h-Y,80)-Math.abs(j)*4;
    if(score>best){a=angle;best=score;}
  }
  var side=Math.random()<.5?-1:1;
  for(var i=0;i<7;i++){
    var z=92+Math.random()*15+Math.floor(i/2)*15;
    var r=i===0?0:(i%2?1:-1)*(9+Math.random()*16);
    F.push({id:i,x:clamp(s.x+z*Math.cos(a)-r*Math.sin(a),24,s.w-24),
      y:clamp(s.y+z*Math.sin(a)+r*Math.cos(a),24,s.h-24),
      a:a+side*.59+Math.random()*.31,v:14+Math.random()*9,
      size:.78+Math.random()*.38,phase:Math.random()*6.28,fear:0});
  }
  s.school={t:0,fish:F,aim:-1,gape:0,hits:0};
}
function wrap(a){return Math.atan2(Math.sin(a),Math.cos(a));}
function chase(s,dt){
  var g=s.school,F=g.fish,t=g.t+=dt;
  if(g.hits>(g.eaten||0)&&t-g.hit>=2.65){g.eaten=g.hits;ate18(s,s.last+dt*1000,false);}
  if(t>=18){if(!g.hits)loss18(s,s.last+dt*1000);s.school=null;s.decide=0;return;}
  var c=Math.cos(s.a),b=Math.sin(s.a),best=1e6,prey=null,next=[];
  for(var i=0;i<F.length;i++){
    var f=F[i],dx=f.x-s.x,dy=f.y-s.y,D=distance(dx,dy),lateral=c*dy-b*dx;
    var cost=D+Math.abs(wrap(Math.atan2(dy,dx)-s.a))*54-(g.aim===f.id?32:0);
    // Hysteresis discourages retargeting between near-equal moving fish.
    if(g.aim===f.id&&c*dx+b*dy> -6){
      cost-=30+26*(1-smooth((t-(g.lockAt||0))/.9));
    }
    if(cost<best){best=cost;prey=f;}
    var vx=Math.cos(f.a)*.84,vy=Math.sin(f.a)*.84,n=0,ax=0,ay=0;
    for(var j=0;j<F.length;j++)if(i!==j){
      var o=F[j],x=o.x-f.x,y=o.y-f.y,l=Math.max(.1,distance(x,y));
      if(l<98){
        n++;ax+=.60*Math.cos(o.a)+.025*x;ay+=.60*Math.sin(o.a)+.025*y;
        var push=Math.max(0,21-l)*.16/l;
        vx-=x*push;vy-=y*push;
      }
    }
    var alarm=smooth((79-D+4*(f.id%3))/52);
    var fear=f.fear+(alarm-f.fear)*(1-Math.exp(-dt*(alarm>f.fear?6:1.45)));
    if(n){vx+=ax/n*(1-.72*fear);vy+=ay/n*(1-.72*fear);}
    var split=(lateral>0?1:-1)*fear*(f.id%3===0?.59:1.55);
    vx+=fear*dx/Math.max(D,1)-b*split;vy+=fear*dy/Math.max(D,1)+c*split;
    vx+=.076*(Math.max(0,51-f.x)-Math.max(0,f.x-s.w+51));
    vy+=.076*(Math.max(0,51-f.y)-Math.max(0,f.y-s.h+51));
    var k=dt*(2.3+fear*3),a=f.a+clamp(wrap(Math.atan2(vy,vx)-f.a)+.19*Math.sin(t*1.71+f.id),-k,k);
    var v=f.v+((17+f.id%4*2+fear*(18+f.id%3*6))-f.v)*(1-Math.exp(-dt*3.2));
    next.push({id:f.id,x:f.x+v*dt*Math.cos(a),y:f.y+v*dt*Math.sin(a),a:a,v:v,
      size:f.size,phase:f.phase+dt*(5+.13*v),fear:fear});
  }
  g.fish=next;
  var open=0,after=g.hit==null?100:t-g.hit;
  // Break a tight pursuit before the prey can lead us around the same circle.
  if(g.course27==null)g.course27=s.a;
  if(Math.abs(s.a-g.course27)>3.85&&after>2.72){
    g.pass27=t+2.1;g.aim=-1;g.course27=s.a;
  }
  if(t<g.pass27&&!s.escape){
    s.want=clamp(wrap(Math.atan2(s.h/2-s.y,s.w/2-s.x)-s.a)*.008,-.012,.012);
    s.target=29;s.coast=false;
  }
  if(prey&&!(t<g.pass27)&&t<15.05&&t>.8&&after>2.72&&g.hits<2){
    if(g.aim!==prey.id)g.lockAt=t;
    g.aim=prey.id;
    var dx=prey.x-s.x,dy=prey.y-s.y,D=distance(dx,dy),lead=Math.min(.78,D/85);
    var err=wrap(Math.atan2(dy+Math.sin(prey.a)*prey.v*lead,dx+Math.cos(prey.a)*prey.v*lead)-s.a);
    var side=c*dy-b*dx,front=c*dx+b*dy;
    if(!s.escape){
      s.want=clamp(err*.051,-.029,.029);
      var charge=smooth((t-.85)/1.45)*smooth((2.1-Math.abs(err))/1.65);
      s.target=20+46*charge;
      s.coast=false;
    }
    open=6.4*smooth((32-D)/19)*smooth((1.1-Math.abs(err))/.76);
    if(front<4&&front>-10&&Math.abs(side-2.5)<5.5&&g.gape>1.6){
      g.hit=t;g.hits++;g.aim=-1;
      g.food={x:front,y:side,a:wrap(prey.a-s.a),size:prey.size,phase:prey.phase};
      next.splice(F.indexOf(prey),1);after=0;
    }
  }
  if(after<2.72){
    open=5.7*(1-smooth((after-.18)/.36));
    s.target=13;s.coast=false;if(!s.escape)s.want*=Math.exp(-dt*10.7);
  }
  eyeFocus(s,dt);g.gape+=(open-g.gape)*(1-Math.exp(-dt*13));
}
function minnows(s,d){
  var g=s.school,out=[];
  if(!g)return out;
  function fish(x,y,a,sz,phase,alpha){
    if(alpha<.01)return;
    var c=Math.cos(a),b=Math.sin(a),pts=[];
    var outline=[[7,0],[5,-1.65],[1,-2.4],[-3,-1.8],[-6,-.5],[-10,-3.1],[-9,0],[-10,3.1],[-6,.5],[-3,1.8],[1,2.4],[5,1.65]];
    for(var i=0;i<outline.length;i++){
      var u=outline[i][0],v=outline[i][1]+.017*Math.min(0,u)*Math.min(0,u)*Math.sin(phase+u*.23);
      pts.push([d*(x+sz*(c*u-b*v)),d*(y+sz*(b*u+c*v))]);
    }
    out.push({pts:pts,width:1,color:"#"+("0"+Math.round(alpha*255).toString(16)).slice(-2)+"000000"});
  }
  for(var i=0;i<g.fish.length;i++){
    var f=g.fish[i],fade=smooth((g.t-.07*f.id)/1.05)*smooth((18-g.t-.06*f.id)/1.7);
    fish(f.x,f.y,f.a,f.size,f.phase,fade*smooth(Math.min(f.x,f.y,s.w-f.x,s.h-f.y)/14));
  }
  if(g.food&&g.t-g.hit<.52){
    var h=g.food,t=g.t-g.hit,r=smooth(t/.52),x=h.x-(18+h.x)*r,y=h.y+(2-h.y)*r;
    fish(s.x+x*Math.cos(s.a)-y*Math.sin(s.a),s.y+x*Math.sin(s.a)+y*Math.cos(s.a),
      s.a+h.a*(1-r),h.size*(1-.4*r),h.phase+12*t,1-smooth((t-.34)/.18));
  }
  return out;
}
function eyePose(s){
 var g=s.school, aim=0,blink=0,miss=0;
 function pulse(t,up,hold,end){return smooth(t/up)*(1-smooth((t-hold)/(end-hold)));}
 if(g){
   aim=g.focus||0;
   if(g.hit!=null)blink=pulse(g.t-g.hit,.10,.22,.45);
   if(g.miss!=null)miss=pulse(g.t-g.miss-.35,.18,.62,1.03);
 }
 if(s.loot)blink=pulse(s.returnTime-7.87,.19,.38,.73);
 return [12.15-.60*aim,4.3-.55*aim+.32*miss,(1.25+.46*aim-.42*miss)*(1-.78*blink)];
}
function eyeFocus(s,dt){
 var g=s.school;if(!g)return;
 var intent=0;
 if(g.hit!=null&&g.t-g.hit<2.72)g.near=null;
 for(var i=0;i<g.fish.length;i++){
   var f=g.fish[i],dx=f.x-s.x,dy=f.y-s.y,d=distance(dx,dy);
   var along=dx*Math.cos(s.a)+dy*Math.sin(s.a);
   if(g.aim===f.id&&along>0&&g.t<15.05&&!(g.hit!=null&&g.t-g.hit<2.72)){
     intent=smooth((120-d)/68);
     if(d<27)g.near=f.id;
   }
   if(g.near===f.id&&along< -6){
     g.miss=g.t;g.near=null;
   }
 }
 var prev=g.focus||0;
 g.focus=prev+(intent-prev)*(1-Math.exp(-dt*5));
}
function step(s,dt,pen){
  s.age+=dt;
  if(s.nap){
    s.beatRate=1;s.banking*=Math.exp(-dt*3);s.speed*=Math.exp(-dt*3.5);s.amp+=(.08+.26*s.twitch-s.amp)*(1-Math.exp(-dt*4));s.phase+=dt*(1+8*s.twitch);
    s.hide=0;return;
  }
  if(s.age>=s.decide)plan(s,pen);
  if(s.bed){s.target=s.play?5:clamp(distance(s.x-s.bx,s.y-s.by)*.20,6,18);s.coast=false;}
  if(s.shock){s.coast=false;s.target=19+31*s.shock;}
  if(s.stretch)s.target=7+10*s.stretch;
  if(s.rising){s.coast=false;s.target=7+10*smooth((s.returnTime-5)/5);}
  if(s.school)chase(s,dt);
  if(s.swim26&&!pen&&!s.school&&!s.bed&&!s.escape){
    var t26=s.age-s.swim26+1;
    if(t26>14)s.swim26=0;
    else{
      s.coast=t26>2&&t26<4;
      s.target=19+17*smooth((t26-4)/1.4)*(1-smooth((t26-8)/3));
      if(Math.min(s.x,s.w-s.x,s.y,s.h-s.y)>86){
        var bend26=smooth((t26-4)/1.5)*(1-smooth((t26-9)/2));
        s.want+=(.026*s.side26-s.want)*bend26;
      }
    }
  }
  if(s.escape){
    s.coast=false;
    s.target=Math.min(s.target,31);
  }
  if(!s.school&&!s.nap&&!s.rising&&!s.bed&&!s.shock&&!s.escape&&(!pen||distance(pen.x-s.x,pen.y-s.y)>110))
    s.target20=s.target*(s.pace20||1);
  else s.target20=s.target;
  // Tail thrust builds before the centre of mass accelerates. Maintain inertial glide.
  var turn=Math.abs(s.k)/.029,drive=clamp((s.target20-s.speed)/30,0,1);
  var amp=s.coast?.12:clamp(.28+s.target20*.028+.14*turn+.16*drive,.38,1.24);
  amp+=.27*(s.flurry||0);
  s.amp+=(amp-s.amp)*(1-Math.exp(-dt*(amp>s.amp?4.1:2.65)));
  var rate=.94+2.15*s.amp+.032*s.speed+4.9*(s.flurry||0);
  s.beatRate+=(rate-s.beatRate)*(1-Math.exp(-dt*5));
  s.phase+=dt*s.beatRate;
  var prev=s.speed;
  s.speed+=((s.coast?2:s.target20)-s.speed)*(1-Math.exp(-dt*(s.coast?.62:s.escape?3.55:s.school?2.3:1.25)));
  var oldK=s.k;
  s.k+=(s.want-s.k)*(1-Math.exp(-dt*(s.escape?7.2:4.8)));
  s.banking+=(s.k/.029-s.banking)*(1-Math.exp(-dt*6));
  var ds=.5*(prev+s.speed)*dt,da=.5*(oldK+s.k)*ds;
  var mid=s.a+.5*da;
  s.a+=da;
  s.x=clamp(s.x+ds*Math.cos(mid),30,s.w-30);
  s.y=clamp(s.y+ds*Math.sin(mid),30,s.h-30);
  s.res+=ds;
  while(s.res>=4){s.res-=4;s.history.unshift(s.a-s.res*s.k);s.history.pop();}
  var proximity=1e5;
  if(pen&&!s.rubber){
    var px=s.x,py=s.y;
    for(var i=0;i<18;i++){
      proximity=Math.min(proximity,distance(px-pen.x,py-pen.y));
      px-=4*Math.cos(s.history[i]);py-=4*Math.sin(s.history[i]);
    }
  }
  var cover=1-smooth((proximity-38)/43);
  s.hide=cover>s.hide?Math.min(cover,s.hide+dt*12):Math.max(cover,s.hide-dt*.96);
}
function heading(s,z){
  if(z<s.res)return s.a-s.k*z;
  var u=(z-s.res)/4,k=Math.floor(u);
  return s.history[k]+(u-k)*(s.history[k+1]-s.history[k]);
}
var FOCUS_MS=180000, REST_MS=30000;
function dive(s,now,pen){
  var p=s.pen, fresh=p&&p.when===now;
  if(fresh){
    if(s.previousEnd&&now-s.previousEnd>=REST_MS)s.focus=null;
    if(s.focus==null)s.focus=now;
    s.previousEnd=p.down?0:now;
    if(s.rising){s.rising=0;s.away=!s.previewMeal26;s.previewMeal26=false;s.loot=false;}
  }
  var idle=p&&!p.down?now-p.when:0;
  if(idle>=REST_MS)s.focus=null;
  if(!s.away&&!s.rising&&s.focus!=null&&now-s.focus>=FOCUS_MS-30000*s.habit.long&&(fresh||(p&&p.down))){
    s.away=true;s.level=0;s.loot=false;
  }
  if(s.mem.search&&now>=s.mem.search&&!s.school&&!s.nap&&!s.rising&&!s.bed&&!s.noPen){
    s.mem.search=0;s.mem.finding=now;s.away=true;s.level=s.level||0;s.loot=false;
  }
  if(s.preview){
    s.preview=false;s.away=false;s.rising=now-5500;s.level=0;s.loot=true;s.previewMeal26=true;
  }
  var dt=clamp(now-s.last,0,3500);
  if(s.away){
    s.level=Math.min(1,s.level+dt/3500);
    var searchIdle=s.mem.finding?now-Math.max(s.mem.finding,p?p.when:0):0;
    if(s.level>=1&&(s.previewReturn||(!s.noPen&&!(p&&p.down)&&(s.mem.finding?searchIdle:idle)>=REST_MS))){
      var bottom=!!pen&&pen.y<s.h/2;
      if(!pen&&p)bottom=p.y<s.lastDocHeight/2;
      reset(s,s.w,s.h);
      if(bottom){s.y=s.h-55;s.x=s.w-105;s.a=Math.PI;s.history.fill(Math.PI);}
      s.speed=6;s.amp=.38;s.away=false;s.rising=now;
      s.loot=s.previewReturn||!!s.mem.finding||(!(now<s.mem.sated)&&Math.random()<.38);s.previewReturn=false;s.focus=null;
    }
  }
  if(s.rising){
    s.returnTime=(now-s.rising)/1000;
    s.level=Math.max(0,1-s.returnTime/5.5);
    if(s.loot&&s.returnTime>=11.4&&s.mem.returnId!==s.rising){
      s.mem.returnId=s.rising;ate18(s,now,!!s.mem.finding);s.mem.finding=0;
    }
    if(s.returnTime>=(s.loot?11.8:10)){s.rising=0;s.loot=false;s.previewMeal26=false;}
  }
  s.depth=smooth(s.level||0);
}
// The last painted shark polygons, in screen pixels. Never include shoal, loot or lettering.
function segment19(poly,a,b){
  var inside=false,dx=b[0]-a[0],dy=b[1]-a[1];
  for(var j=poly.length-2,i=0;i<poly.length;j=i,i+=2){
    var x=poly[j],y=poly[j+1],ex=poly[i]-x,ey=poly[i+1]-y;
    if((y>b[1])!==(poly[i+1]>b[1])&&b[0]<x+ex*(b[1]-y)/ey)inside=!inside;
    var den=dx*ey-dy*ex;
    if(Math.abs(den)<.00001)continue;
    var u=((x-a[0])*ey-(y-a[1])*ex)/den,v=((x-a[0])*dy-(y-a[1])*dx)/den;
    if(u>=0&&u<=1&&v>=0&&v<=1)return true;
  }
  return inside;
}
function detect19(s,m,events,now){
  var tool=null;
  try{tool=call("tool.current");}catch(ignore){}
  s.rubber=!!tool&&(tool.isEraser===true||String(tool.tool).toLowerCase()==="eraser");
  var v=m.v,angle=v.rotationDeg*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
  var prev=s.rubPoint;s.rubPoint=null;
  if(!s.rubber||!s.outline||!s.outline.length||now<s.grace19||s.demo)return;
  for(var j=0;j<events.length;j++){
    var e=events[j];
    if(e.seq===s.initial||e.type==="end"){prev=null;continue;}
    var x=(e.x-v.docWidth/2)*m.s*(v.flipX?-1:1),y=(e.y-v.docHeight/2)*m.s*(v.flipY?-1:1);
    var b=[v.viewportWidth/2+v.panX+x*cs-y*sn,v.viewportHeight/2+v.panY+y*cs+x*sn];
    var a=prev&&e.type==="move"&&e.seq===prev.seq+1?prev.b:b;
    for(var k=0;k<s.outline.length;k++){
      if(segment19(s.outline[k],a,b)){s.erased19=true;return;}
    }
    prev={seq:e.seq,b:b};
  }
  s.rubPoint=prev;
}
function status19(label){
  try{call("panel.setStatus",label?{id:"test",text:label}:{id:"test",clear:true});}catch(ignore){}
}
function cancelWatch20(c){
  if(!c||!c.watchJob20)return;
  try{call("jobs.cancel",{jobId:c.watchJob20});}catch(ignore){}
  c.watchJob20=null;
}
function after19(ms,args){return call("jobs.afterScript",{delayMs:ms,entry:"tick",args:args});}
function vanish19(s,c,now){
  cancelWatch20(c);
  c.id=0;c.beat=0;c.dead19=now+60000;c.ad19=0;c.until=0;c.habit=s.habit;
  save(c);call("overlay.clear");status19("鲨被擦了 · 60 秒");
  after19(60000,{ready19:c.dead19});
}
// The ad is animated by the panel. No overlay or per-frame script chain.
function cancelReel21(c){
  var list=c.reelJobs21||[];
  for(var i=0;i<list.length;i++)try{call("jobs.cancel",{jobId:list[i]});}catch(ignore){}
  c.reelJobs21=[];
}
function reel19(c,now){
  if(!c.dead19||!c.ad19||now-c.ad19<6000)return;
  var jobs=c.reelJobs21;
  c.reelJobs21=[];c.ad19=0;c.dead19=0;c.id=now;c.beat=now;c.mode=-1;c.until=0;c.recall=null;
  c.scene20=null;c.hit20=0;c.phase20=now;c.noPen=false;
  save(c);
  cancelReel21({reelJobs21:jobs});
  try{call("overlay.clear");}catch(ignore){}
  status19("");
  tick({id:now,last:now,start:now,spawn21:true,grace19:now+3000,seed:Math.floor(Math.random()*1e8)+1});
}
function revival19(c,action,now){
  if(action==="hide"){
    cancelReel21(c);c.ad19=0;save(c);status19("");call("overlay.clear");
  }
  var wait=Math.max(0,Math.ceil((c.dead19-now)/1000));
  if(!wait&&!c.ad19&&action==="revive19"){
    c.ad19=now;c.reelJobs21=[];
    try{call("overlay.clear");}catch(ignore){}
    // Independent callbacks survive a busy host dropping the first wakeup.
    var times=[6000,6730,8210];
    for(var i=0;i<times.length;i++)try{
      var result=after19(times[i],{reel19:now});
      if(result&&result.jobId)c.reelJobs21.push(result.jobId);
    }catch(ignore){}
    save(c);status19("离线小剧场");
  }
  return {tree:{title:"旁观者·弧鲨",items:[
    {type:"text",label:"被擦掉了",value:wait?"还差 "+wait+" 秒。":c.ad19?"广告播完自动巡游。":"我还能再游一圈。"},
    {type:"button",id:"revive19",label:"看广告复活 · 6 秒（离线）"},
    {type:"button",id:"hide",label:"停止播放并隐藏"}
  ]}};
}
function poll(s,m,now,d){
  try{
    if(s.seq==null){var last=call("stroke.latest").seq;s.seq=Math.max(0,last-1);if(last)s.initial=last;}
    var r=call("stroke.poll",{since:s.seq,max:256});
    s.noPen=false;if(r.latest<s.seq){s.outline=null;s.rubPoint=null;s.school=null;s.due=0;s.initial=null;s.seq=0;delete s.pen;s.away=false;s.focus=null;s.level=0;}
    if(r.events.length){
      detect19(s,m,r.events,now);
      var e=r.events[r.events.length-1];
      s.seq=e.seq;if(e.seq===s.initial&&e.type==="end")return null;s.pen={x:e.x,y:e.y,down:e.type!=="end",when:now};
      s.decide=0;
    }
  }catch(e){s.noPen=true;}
  var p=s.pen,v=m.v;
  if(!p||(!p.down&&now-p.when>3500))return null;
  var a=v.rotationDeg*Math.PI/180,dx=(p.x-v.docWidth/2)*m.s*(v.flipX?-1:1),dy=(p.y-v.docHeight/2)*m.s*(v.flipY?-1:1);
  return {x:(v.viewportWidth/2+v.panX-m.left+dx*Math.cos(a)-dy*Math.sin(a))/d,
          y:(v.viewportHeight/2+v.panY-m.top+dx*Math.sin(a)+dy*Math.cos(a))/d,down:p.down};
}

// Each expression has exactly one visible eye and one mouth corner.
var faces17=["round v","dot cup","rest kiss","flat slack","ring flat","small flat","round flat","side flat","dot wave","happy smile","squeeze short","rest open","happy v","flat short"];
function expression17(s,chewing,missed,talking,packed,chew,swallow,sleep,shock){
  if(shock>.18)return 4;
  if(s.look>.1)return 7;
  if(s.yawn>.32)return 11;
  if(sleep>.4)return 2;
  if(swallow>.36)return 9;
  if(s.stretch>.22)return 12;
  if(missed)return 8;
  if(packed>.15)return chew>.55?10:1;
  if(chewing)return 2;
  if(s.droop>.2)return 3;
  if(s.feel>=0)return s.feel;
  if(talking){
    if(s.line==="看我干嘛。"||s.line==="我也在看你。")return 7;
    if(s.line==="数错了。")return 8;
    if(/？$/.test(s.line))return s.until-s.last>3760?5:6;
    return [0,1,7,13,3,9][Math.floor(s.until/17)%6];
  }
  return 13;
}
function profile17(point,band,id,puff){
  var parts=faces17[id].split(" "),eye=parts[0],mouth=parts[1];
  function xy(x,y){return point(16.1-1.24*x,-3.4+1.26*y+.16*puff);}
  function line(fn,r){
    band(18,.36,true,function(t){
      var p=fn(t),a=fn(t-.001),b=fn(t+.001),dx=b[0]-a[0],dy=b[1]-a[1];
      var k=r/Math.max(.00001,Math.sqrt(dx*dx+dy*dy));
      return [xy(p[0]-dy*k,p[1]+dx*k),xy(p[0]+dy*k,p[1]-dx*k)];
    });
  }
  function circle(x,y,r,w){
    if(w>=r){
      band(14,.36,true,function(t){
        var u=t*2-1,h=(r+w)*Math.sqrt(1-u*u);
        return [xy(x+(r+w)*u,y-h),xy(x+(r+w)*u,y+h)];
      });
    }else line(function(t){var a=6.283185307*t;return [x+r*Math.cos(a),y+r*Math.sin(a)];},w);
  }
  if(eye==="round"||eye==="small"||eye==="ring"){
    circle(0,-.34,eye==="small"?.75:1.12,.28);
    if(eye==="ring")circle(.24,-.34,.19,.19);
  }else if(eye==="dot")circle(0,-.34,.46,.46);
  else {
    if(eye!=="squeeze")line(function(t){
      var u=2*t-1;
      return [1.39*u,-.34+(eye==="happy"?u*u-.4:eye==="rest"?.4-u*u:0)];
    },.37);
    if(eye==="side"||eye==="squeeze")line(function(t){
      var u=2*t-1;return [1.14-(eye==="side"?.81:2.16)*Math.abs(u),-.34+u];
    },.34);
  }
  if(mouth==="open")circle(3.55,1.57,.46,.46);
  else line(function(t){
    var u=2*t-1,x=3.55+(mouth==="short"?.77:1.32)*u,y=1.58;
    if(mouth==="kiss"){x=3.43+.71*Math.abs(Math.sin(6.283185307*t));y+=1.04*u;}
    if(mouth==="slack"){x=2.48+1.9*Math.min(1,1.6*t);y+=Math.max(0,2.8*t-1.75)-.4;}
    if(mouth==="wave")y+=.33*Math.sin(9.42477796*t);
    if(mouth==="cup")y+=.56-.87*u*u;
    if(mouth==="v")y+=.54-1.05*Math.abs(u);
    if(mouth==="smile")y+=.24-.29*(1-u)*(1-u);
    return [x,y];
  },.32);
}

function shape(w,h,time,seed,demo,s){

  var d=Math.min(2.5,Math.min(w,h)/280), track=demo?route(w,h,d):null;
  var m=demo?motion(Math.max(0,time),seed||1,track.len/d,true):s;
  if(demo)s.demoDepth22=m.depth;
  if(m.depth>=1||s.hide>=1)return [];
  var phase=m.phase,paths=[],scale=1-.38*m.depth;
  var alpha=("0"+Math.round(255*(1-smooth(m.depth))*(1-s.hide)).toString(16)).slice(-2);
  var R=36,arc=R*Math.PI,B=m.bend;
  var travel=B?(m.x-B.x)*m.dir+(B.dir===m.dir?0:arc):0;
  function lane(z){
    var s=travel-z,x=m.x-m.dir*z,n=0;
    if(B){
      if(s<=0)x=B.x+B.dir*s;
      else if(s<arc){x=B.x+B.dir*R*Math.sin(s/R);n=R*(1-Math.cos(s/R));}
      else {x=B.x-B.dir*(s-arc);n=2*R*(1-smooth((s-arc)/180));}
    }
    var p=track.at(x*d),o=n+3*Math.sin(x/56)-12*m.depth;
    return [p[0]/d+p[2]*o,p[1]/d+p[3]*o];
  }
  // Fixed-length links. Smooth the trajectory before adding the traveling wave.
  var bank=demo?0:clamp(s.banking||0,-1,1),load=Math.abs(bank);
  var roll=(1-(s.sleep||0))*(.46*bank+.08*m.amp*Math.sin(phase-1.6));
  var sway20=.024*Math.sin(s.age*1.85),flick20=(s.twitch||0)*.19*Math.sin(11*s.age);
  var spine=[],head=demo?lane(0):[s.x,s.y],prevAngle=0,X=head[0],Y=head[1];
  Y+=(s.sleep||0)*.7*Math.sin(s.age*1.85);
  for(var i=0;i<=35;i++){
    var z=i*2,f=z/70,lo=demo?lane((z-12)*scale):null,hi=demo?lane((z+12)*scale):null;
    var angle=demo?Math.atan2(lo[1]-hi[1],lo[0]-hi[0]):heading(s,z*scale);
    // Keep the face steady, bend aft of the dorsal fin, lag the caudal lobes.
    var aft=smooth((f-.26)/.74);
    if(demo){
      if(i===0){s.x=head[0];s.y=head[1];s.phase=phase;s.amp=m.amp;s.a=angle;s.k=0;s.res=0;}
      if(i%2===0)s.history[i/2]=s.a+wrap(angle-s.a);
      if(i===34){s.history[18]=s.history[19]=s.history[17];s.k=(s.a-s.history[1])*.25;}
    }
    var wave=(.027+.445*aft*aft)*m.amp*(1-.27*load)*Math.sin(phase-5.42*f-.58*aft);
    wave+=.045*m.amp*aft*Math.sin(phase-6.8*f-.54);
    var rest=s.sleep||0;
    var arch=s.a+(s.curl||0)*f*f+sway20*f;
    angle+=(rest?wrap(arch-angle)*rest:0)+wave+flick20*f*f;
    angle+=(s.stretch||0)*.22*f*f;
    if(i){
      var diff=Math.atan2(Math.sin(angle-prevAngle),Math.cos(angle-prevAngle));
      angle=prevAngle+Math.min(.091,Math.max(-.091,diff));
      var mid=(angle+prevAngle)*.5;
      X-=2*scale*Math.cos(mid);Y-=2*scale*Math.sin(mid);
    }
    spine.push([X,Y,-Math.sin(angle),Math.cos(angle)]);
    prevAngle=angle;
  }
  function point(z,y){
    var k=Math.min(34,Math.floor(z*.5)),u=z*.5-k,a=spine[k],b=spine[k+1];
    return [d*(a[0]+u*(b[0]-a[0])+scale*y*(a[2]+u*(b[2]-a[2]))),
            d*(a[1]+u*(b[1]-a[1])+scale*y*(a[3]+u*(b[3]-a[3])))];
  }
  function band(n,width,white,fn){
    var a=[],b=[];
    for(var i=0;i<=n;i++){
      var e=fn(i/n);
      a.push(e[0]);b.push(e[1]);

    }
    paths.push({pts:a.concat(b.reverse()),width:(white?width:Math.max(width,.79))*d*scale,color:"#"+alpha+(white?"FFFFFF":"000000")});
  }
  function q(a,b,c,t){return (1-t)*(1-t)*a+2*t*(1-t)*b+t*t*c;}
  // Both jaws end at the canvas. No white overpaint.
  function edge(z,a){
    for(var i=1;i<a.length;i++){
      var l=a[i-1],r=a[i];
      if(z<=r[0])return l[1]+(r[1]-l[1])*(z-l[0])/(r[0]-l[0]);
    }
    return a[a.length-1][1];
  }
  // Carry the catch head-first, with the tail protruding past the snout.
  var bite=s.loot?s.returnTime:-1;
  var gulp=.22*smooth((bite-6.7)/.72)+.78*smooth((bite-7.46)/.83);
  var gape=bite<0?0:2.6*(1-smooth((bite-8)/.55))+3.3*smooth((bite-6.7)/.55)*(1-smooth((bite-7.35)/.86))-1.35*smooth((bite-8.2)/.35)*(1-smooth((bite-8.6)/.58));
  if(s.school)gape=s.school.gape;
  gape+=5.5*(s.yawn||0)+3.6*(s.stretch||0)+2.2*(s.shock||0);
  gape+=(s.sleep||0)*(.55+.52*Math.sin(1.85*s.age))+2.8*(s.twitch||0);
  // Occlusion, two unequal compressions, and a traveling throat bulge.
  var meal=bite>=0?bite-7.82:(s.school&&s.school.hit!=null?(s.school.t-s.school.hit-.21)*1.45:-10);
  function pulse(t,center,span){
    var u=clamp((t-center)/span,-1,1);return (1-u*u)*(1-u*u);
  }
  var packed=smooth(meal/.52)*(1-smooth((meal-2.67)/.72));
  var chew=pulse(meal,1.10,.29)+.82*pulse(meal,1.96,.33);
  var puff=packed*(1-.48*chew+.065*pulse(meal,.58,.25)+.05*pulse(meal,1.43,.25));
  var swallow=pulse(meal,3.11,.55);
  var squeeze=packed*(1-.19*chew);
  gape=gape*(1-packed)+.35*packed*chew;
  function jaw(z,y){return point(z,y+gape*clamp((24-z)/16,0,1));}
  if(bite>=0&&gulp<1){
    function prey(z,y){
      var swing=.16+.09*Math.sin(bite*4.2)+.06*Math.sin(bite*7.4);
      var x=10+19*gulp+(z-10)*(1-.64*gulp);
      var offset=2.35+y*(1-.43*gulp)+(10-z)*swing*(1-gulp)+.20*gape;
      if(x>=0)return point(x,offset);
      var a=spine[0];
      return [d*(a[0]+scale*(offset*a[2]-x*a[3])),d*(a[1]+scale*(offset*a[3]+x*a[2]))];
    }
    band(13,.5,false,function(t){
      var z=-6+17*t,b=3.05*Math.pow(Math.sin(Math.PI*t),.74)+.5*(1-t);
      return [prey(z,-b),prey(z,b)];
    });
    band(7,.5,false,function(t){
      var z=-5-7*t,b=.5+3.85*t;
      return [prey(z,-b),prey(z,b)];
    });
  }
  // Teeth and kaomoji are mutually exclusive geometry, never overlapping overlays.
  var hunt=s.school, sinceHit=hunt&&hunt.hit!=null?hunt.t-hunt.hit:100;
  var chewing=bite>=0?(gulp>=1&&meal<3.54):(sinceHit>=.58&&sinceHit<2.65);
  var missed=hunt&&hunt.miss!=null&&hunt.t-hunt.miss<1.15&&hunt.gape<.1;
  var talking=s.until>s.last&&s.cancel!==s.until&&!s.rising;
  var previewing=s.faceDemo&&time>=0&&time<16.8&&!hunt&&!s.loot;
  var showFace=previewing||(s.kao&&!demo&&!s.away&&(
    s.loot?chewing:hunt?(chewing||missed):
      (s.feel>=0||s.nap||s.shock>.18||s.stretch>.22||s.droop>.23||s.yawn>.32||talking)));
  var upper=[[0,-4.8],[5,1],[7,-1.9],[9.2,.95],[11.5,-1.6],[13.6,1.15],[16,-1.2],[18,1.4],[20,-.8],[23,5.45]];
  var lower=[[7.5,2.45],[9,5],[11.2,2.4],[13.4,5.1],[15.6,2.55],[17.7,5.2],[20,2.7],[22,5.3],[24,5.5]];
  var knots=[0,2,4,5,7,9.2,11.5,13.6,16,18,20,23,26,29,32,35,38,41,44,47,49,51,53,55];
  band(knots.length-1,.57,false,function(t){
    var z=knots[Math.round(t*(knots.length-1))];t=z/55;
    var top=q(-4.8,-12,-.4,t)-.23*puff*pulse(z,13,11);
    if(showFace){
      var cheek=-4.8+6.4*t+38*t*(1-t)*(1.27-t);
      cheek+=1.42*puff*pulse(z,15,9)+.46*swallow*pulse(z,22,8);
      return [point(z,top),point(z,cheek)];
    }
    var base=z<23?edge(z,upper):-4.8+6.4*t+38*t*(1-t)*(1.27-t);
    var seam=1.1+.04*(z-12);
    base+=squeeze*pulse(z,13,11)*(seam-base);
    return [point(z,top),point(z,base)];
  });
  var lip=[7.5,7.8,8.4,9,10,11.2,12,13.4,14.6,15.6,16.5,17.7,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35];
  if(!showFace)band(lip.length-1,.42,false,function(t){
    var z=lip[Math.round(t*(lip.length-1))],y=edge(z,lower);
    var root=z<24?y:3,base=z<24?Math.min(6.95,2.45+(z-7.5)*2.3):Math.max(3,6.95-.55*(z-24));
    var swell=1.42*puff*pulse(z,15.2,7.8)+.52*swallow*pulse(z,19+10*smooth((meal-2.56)/1.10),7);
    var seam=1.66+.04*(z-12);
    root+=squeeze*clamp((24-z)/4,0,1)*(seam-root);
    var x=z-.64*puff*pulse(z,10,6);
    return [jaw(x,root),jaw(x,base+swell)];
  });
  band(14,.52,false,function(t){
    return [point(q(17,24,34,t),q(-6,-15,-17,t)),point(q(32,29,34,t),q(-5,-11,-17,t))];
  });
  band(14,.52,false,function(t){
    var tip=35+3.1*roll,height=14-3.6*roll;
    return [point(q(19,23+roll,tip,t),q(4,12-roll,height,t)),point(q(30,30+roll,tip,t),q(3,10-roll,height,t))];
  });
  band(14,.54,false,function(t){
    return [point(q(51,59,70,t),q(.35,-8,-12,t)),point(q(58,61,70,t),q(1,-6,-12,t))];
  });
  band(14,.54,false,function(t){
    return [point(q(51,57,65,t),q(.8,8,9,t)),point(q(58,60,65,t),q(.45,6,9,t))];
  });
  var eye=eyePose(s),sleep=(s.sleep||0)*(1-(s.look||0)),shock=s.shock||0;
  if(!s.blink20||s.age>s.blink20+.25||s.blink20>s.age+16)s.blink20=s.age+6+4*(1+Math.sin(s.age*2.05+seed));
  var blink20=(s.age>s.blink20&&!hunt&&!s.nap)?Math.sin(Math.PI*(s.age-s.blink20)/.25):0;
  var lid=clamp(blink20+.94*swallow+sleep+(s.droop||0)+(s.yawn||0)*.66+(s.stretch||0)*.55,0,1);
  var wide=eye[1]+(.65*lid)-shock*1.1-(s.look||0)*.95;
  var high=eye[2]*(1-lid)+.63*lid+2.1*shock+.82*(s.look||0);
  if(showFace){
    var expression=previewing?Math.floor(time/1.2):expression17(s,chewing,missed,talking,packed,chew,swallow,sleep,shock);
    if(s.face20!==expression){s.face20=expression;s.faceAt20=time;}
    var open20=.42+.58*smooth((time-s.faceAt20)/.16);
    profile17(function(z,y){
      var center=z>13.9?-3.8:-1.35;
      return point(z,center+(y-center)*open20);
    },band,expression,puff);
  }else{
  s.face20=-1;
  band(12,.38,true,function(t){
    var z=eye[0]+wide*(t-.5),cy=-4.1+lid*(.95-4.8*(t-.5)*(t-.5));
    var r=high*.5*(1-shock+shock*Math.sqrt(4*t*(1-t)));
    return [point(z,cy-r),point(z,cy+r)];
  });
  }
  // Hide smoothly if a resize or a tight bend brings a fin to the frame.
  var gap=1e6;
  for(var j=0;j<paths.length;j++)for(var l=0;l<paths[j].pts.length;l++){
    var pt=paths[j].pts[l];gap=Math.min(gap,pt[0],pt[1],w-pt[0],h-pt[1]);
  }
  if(gap<=0)return [];
  if(gap<8*d){
    var fade=("0"+Math.round(parseInt(alpha,16)*smooth(gap/(8*d))).toString(16)).slice(-2);
    for(var j=0;j<paths.length;j++)paths[j].color="#"+fade+paths[j].color.slice(3);
  }
  return paths;
}
// Handwritten glyphs for the wake, in a 20-unit em square.
var strokes={
 '一':[[2,11,18,9]],
 '先':[[6,2,3,8],[5,6,16,5],[10,1,10,10],[2,11,18,10],[8,11,7,15,3,18],[12,11,12,16,13,18,18,17,18,14]],
 '走':[[4,5,16,5],[10,1,10,9],[2,10,18,9],[10,10,10,16],[10,13,16,12],[6,12,5,16,2,19],[5,14,10,17,18,18]],
 '了':[[4,4,16,3,10,9,11,12,11,16,10,18,7,16]],
 '回':[[3,3,3,18],[3,4,17,3,17,18],[3,17,17,17],[7,8,7,13,13,12,13,7,7,8]],
 '来':[[3,5,17,4],[5,7,7,9],[15,6,13,9],[2,11,18,10],[10,1,10,18],[9,11,6,15,2,17],[11,11,15,15,18,16]],
 '看':[[15,2,4,4],[4,7,16,6],[2,10,18,9],[10,3,8,9,5,13,1,15],[7,11,7,19],[7,11,16,11,16,19],[7,14,16,13],[7,16,16,15],[7,18,16,18]],
 '再':[[2,3,18,2],[4,7,4,18],[4,7,16,6,16,18,13,17],[10,3,10,14],[5,11,15,10],[1,15,19,14]],
 '圈':[[2,2,2,19],[2,3,18,2,18,19],[2,18,18,18],[6,5,7,6],[14,4,13,6],[5,7,15,7],[4,10,16,9],[10,4,8,9,4,13],[12,9,16,13],[8,11,13,11,12,14,10,13],[7,13,7,16,14,16,14,14]],

 '我':[[8,2,3,5],[1,9,17,6],[6,4,6,17,4,16],[1,15,9,10],[10,1,11,8,13,14,17,18,18,14],[16,9,12,14,8,17],[14,2,16,4]],
 '去':[[4,6,16,5],[10,2,10,10],[2,11,18,10],[9,11,5,17,15,15],[13,13,17,18]],
 '转':[[1,5,8,4],[5,1,2,11,8,10],[6,7,6,18],[1,15,8,13],[10,5,17,4],[9,9,19,8],[14,1,11,12,18,11,14,16],[11,14,16,18]],
 '。':[[3,15,4,13,6,13,7,15,6,17,4,17,3,15]]
};
var lines=["你那边也下雨吗？","看我干嘛。","我又不会画。","你那边几点了？","这儿晒不到太阳。","我在数圈。","数错了。","我刚才路过这儿。","你在等我说话？","我也在看你。","我以前是个句号。","这块归我游。","我游得出这张画吗？","你那边有海吗？","你那边也这么安静？","隔着玻璃闻不到。","刚才想说什么来着。","我不急。","你画过海吗？","我看看。","你在想下一笔？","我猜的。","有点想吃鱼。","别把我画进去。","我就看看。","今天水挺浅。","我在这儿拐过弯。","你那边有风吗？","画条鱼吧。","画出来也吃不到。"];
var trails=["我去转转。","我先走了。","我回来了。","我去看看。","走了。","转一圈。","再转一圈。","我先去看看。"];
function speech(s,now){
  var manual=s.request&&s.request!==s.handled;
  if(manual){s.handled=s.request;s.manual20=s.request;}
  if(now>=s.manual20)s.manual20=0;
  if((s.quiet20&&!manual&&!s.manual20)||s.noPen||s.away||s.rising||s.nap||s.bed||s.school||s.demo||s.hide>.05||(s.pen&&(s.pen.down||s.pen.when===now))){
    s.until=0;s.sayAt=0;return;
  }
  var r=s.mem&&s.mem.pending;
  if(!manual&&r&&now>=r.at&&now<r.end&&(now>=(s.cool||0)||r.text==="找到了。")&&!(s.until>now)){
    s.mem.pending=null;
    if((s.recent||[]).indexOf(r.text)<0){
      s.mode=0;s.previousMode=0;s.line=r.text;s.until=now+4500;s.cool=now+100000;s.sayAt=s.cool;
      s.recent=(s.recent||[]).concat([r.text]).slice(-6);return;
    }
  }
  if(!s.sayAt)s.sayAt=now+18000+14000*s.habit.short+Math.random()*16000;
  if(!manual&&(now<s.sayAt||now<(s.cool||0)))return;
  if(!manual&&s.previousMode===0&&s.speed<10){s.sayAt=now+1800;return;}
  s.mode=manual?s.requestMode:((s.speed>=10&&(s.previousMode===0||Math.random()<.35))?1:0);
  if(!manual&&s.previousMode===1)s.mode=0;
  var bank=s.mode?trails:lines;
  var recent=s.recent||(s.recent=[]),available=bank.filter(function(t){return recent.indexOf(t)<0&&(!(now<s.mem.sated)||t!=="有点想吃鱼。");});
  s.line=available[Math.floor(Math.random()*available.length)];
  recent.push(s.line);if(recent.length>6)recent.shift();
  s.previousMode=s.mode;s.until=now+4500;s.cool=now+100000+Math.random()*75000;s.sayAt=s.cool;
}
function dialogue(s,now,m,d,out){
  if(!s.until||now>=s.until||s.cancel===s.until||s.away||s.rising||s.nap||s.school||s.demo)return;
  if(s.noPen||(s.pen&&(s.pen.down||s.pen.when>=s.until-4500))){s.cancel=s.until;return;}
  var mode=s.mode||0,t=4.5-(s.until-now)/1000,w=s.w,h=s.h;
  var line=s.line;
  var cx=s.x-24*Math.cos(s.a),cy=s.y-24*Math.sin(s.a);
  var span=line.length*14,half=span/2+9;
  var x=clamp(cx,half+5,w-half-5);
  if(s.mark!==s.until){s.mark=s.until;s.below=cy<65;s.left=Math.cos(s.a)>0;}
  var side=s.below?1:-1,y=clamp(cy+side*42,15,h-15);
  var fade=smooth(t/.24)*smooth((4.5-t)/.52);
  function color(a,rgb){return "#"+("0"+Math.round(255*a*fade).toString(16)).slice(-2)+rgb;}
  function pt(x,y){return m.pt(x*d,y*d);}
  function path(p,fill,a,rgb,sw){
    out.push({type:"path",closed:fill,fill:fill,points:p,color:color(a,rgb),strokeWidth:clamp(sw*d/m.s,.25,32)});
  }
  if(mode===1){
    x=clamp(cx+(s.left?-1:1)*(49+half),half+3,w-half-3);
    y=cy+side*clamp(38-(Math.abs(x-cx)-half)*.83,2,39);
  }
  for(var k=0;k<line.length;k++){
    var lag=mode===1&&s.left?line.length-1-k:k;
    var age=t-lag*(mode===1?.19:.12),opacity=smooth(age/.22);
    if(!opacity)continue;
    var px=x+(k-(line.length-1)/2)*14,py=y+3*(1-opacity);
    if(mode===1){
      py+=4.4*Math.sin(2.2*t+k*.86);
      var paths=strokes[line[k]],angle=.17*Math.cos(2.2*t+k*.86);
      for(var j=0;j<paths.length;j++){
        var p=[],arr=paths[j];
        for(var l=0;l<arr.length;l+=2){
          var u=(arr[l]-10)*.68,v=(arr[l+1]-10)*.68;
          p.push(pt(px+u-v*angle,py+v+u*angle));
        }
        path(p,false,.81*opacity,"292D30",1.04);
      }
    }else{
      var p=pt(px,py+4.8);
      out.push({type:"text",x:p[0],y:p[1],text:line[k],align:"center",size:12,color:color(opacity*.75,"252B2F")});
    }
  }
}
// The host transforms cached overlay geometry between script runs.
// Remove it once per gesture, and redraw only after a quiet interval.
function quiet23(s,now){
  s.outline=null;s.rubPoint=null;
  s.viewUntil23=now+170;
  if(!s.viewBlank23){
    if(!s.cleared&&!s.empty20)call("overlay.clear");
    s.viewBlank23=true;
  }
}
function camera23(s,m,now){
  var v=m.v,last=s.view23;
  var a=[m.s,v.panX,v.panY,v.rotationDeg,v.viewportWidth,v.viewportHeight,!!v.flipX,!!v.flipY,v.docWidth,v.docHeight];
  // Accumulate subpixel drift against the last significant change.
  var moved=last&&(Math.abs(Math.log(a[0]/last[0]))>.00045||
    Math.abs(a[1]-last[1])>.55||Math.abs(a[2]-last[2])>.55||
    Math.abs(wrap((a[3]-last[3])*Math.PI/180))>.00052||
    a[4]!==last[4]||a[5]!==last[5]||a[6]!==last[6]||a[7]!==last[7]||a[8]!==last[8]||a[9]!==last[9]);
  if(!last||moved){s.view23=a;s.lane26=null;}
  if(moved)quiet23(s,now);
  if(!s.viewUntil23)return 1;
  if(now<=s.viewUntil23)return 0;
  var gain=smooth((now-s.viewUntil23)/300);
  if(gain>=1)s.viewUntil23=0;
  return gain;
}
// Intersect the viewport with the four rotated paper edges in screen pixels.
// Fit an axis-aligned swimming lane inside that convex polygon.
function lane26(m){
  var v=m.v,w=v.viewportWidth,h=v.viewportHeight,x=w/2+v.panX,y=h/2+v.panY;
  var a=v.rotationDeg*Math.PI/180,c=Math.cos(a),n=Math.sin(a);
  var edges=[[1,0,w],[-1,0,0],[0,1,h],[0,-1,0]];
  function pair(u,t,r){
    edges.push([u,t,r+u*x+t*y],[-u,-t,r-u*x-t*y]);
  }
  pair(c,n,v.docWidth*m.s/2);pair(-n,c,v.docHeight*m.s/2);
  var poly=[[0,0],[w,0],[w,h],[0,h]];
  for(var i=4;i<8;i++){
    var e=edges[i],out=[];
    for(var j=0;j<poly.length;j++){
      var p=poly[j],q=poly[(j+1)%poly.length];
      var b=e[2]-e[0]*p[0]-e[1]*p[1],d=e[2]-e[0]*q[0]-e[1]*q[1];
      if(b>=0)out.push(p);
      if((b<0)!==(d<0))out.push([p[0]+(q[0]-p[0])*b/(b-d),p[1]+(q[1]-p[1])*b/(b-d)]);
    }
    poly=out;if(!poly.length)return null;
  }
  var cx=0,cy=0,best=0,rect=null;
  for(i=0;i<poly.length;i++){cx+=poly[i][0];cy+=poly[i][1];}
  cx/=poly.length;cy/=poly.length;
  function fit(u,t){
    var rx=Math.min(u,w-u),ry=Math.min(t,h-t);
    for(var k=4;k<8;k++){
      var z=edges[k],space=z[2]-u*z[0]-t*z[1];
      if(Math.abs(z[0])>1e-8)rx=Math.min(rx,space/Math.abs(z[0]));
      if(Math.abs(z[1])>1e-8)ry=Math.min(ry,space/Math.abs(z[1]));
    }
    if(rx<3||ry<3)return;
    for(var l=1;l<=10;l++){
      var dx=rx*l/10,dy=ry;
      for(k=4;k<8;k++){
        z=edges[k];
        if(Math.abs(z[1])>1e-8)dy=Math.min(dy,(z[2]-u*z[0]-t*z[1]-Math.abs(z[0])*dx)/Math.abs(z[1]));
      }
      var score=dx*dy*Math.min(1,2*Math.min(dx,dy)/Math.max(dx,dy));
      if(score>best&&dx>3&&dy>3){best=score;rect=[u-dx+1,t-dy+1,2*dx-2,2*dy-2];}
    }
  }
  fit(cx,cy);
  for(i=0;i<poly.length;i++){
    p=poly[i];q=poly[(i+1)%poly.length];
    fit(.75*cx+.25*p[0],.75*cy+.25*p[1]);
    fit(.75*cx+.125*(p[0]+q[0]),.75*cy+.125*(p[1]+q[1]));
  }
  return rect;
}
// Move the entire silhouette together at tight turns, never clip individual fins.
function contain26(paths,w,h){
  var x=w,y=h,r=0,b=0;
  for(var i=0;i<paths.length;i++)for(var j=0;j<paths[i].pts.length;j++){
    var p=paths[i].pts[j];x=Math.min(x,p[0]);r=Math.max(r,p[0]);y=Math.min(y,p[1]);b=Math.max(b,p[1]);
  }
  var dx=Math.max(0,-x)-Math.max(0,r-w),dy=Math.max(0,-y)-Math.max(0,b-h);
  if(dx||dy)for(i=0;i<paths.length;i++)for(j=0;j<paths[i].pts.length;j++){
    p=paths[i].pts[j];paths[i].pts[j]=[p[0]+dx,p[1]+dy];
  }
}

function draw(state,now){
  var m=mapper(),w=m.v.viewportWidth,h=m.v.viewportHeight;
  if(!(w>0&&h>0&&m.s>0)){quiet23(state,now);return;}
  var gain23=camera23(state,m,now);
  var box=state.lane26||(state.lane26=lane26(m));
  if(!box){quiet23(state,now);return;}
  w=box[2];h=box[3];m.left=box[0];m.top=box[1];
  var doc=m.pt;m.pt=function(x,y){return doc(x+m.left,y+m.top);};
  var d=Math.min(2.5,Math.min(w,h)/280),time=(now-state.start)/1000;
  if(!state.w)reset(state,w/d,h/d);
  else if(state.w!==w/d||state.h!==h/d){
    var sx=w/d/state.w,sy=h/d/state.h;
    state.w=w/d;state.h=h/d;
    state.x=clamp(state.x*sx,30,state.w-30);state.y=clamp(state.y*sy,30,state.h-30);
    if(state.bed){state.bx*=sx;state.by*=sy;}
    if(state.school)for(var fi=0;fi<state.school.fish.length;fi++){
      var f26=state.school.fish[fi];f26.x*=sx;f26.y*=sy;
    }
    state.goal=0;state.decide=0;
  }
  if(state.spawn21){
    state.spawn21=false;state.x=state.w*.45;state.y=state.h*.52;
    state.goal=0;state.decide=0;
  }
  if(state.hitW!==w||state.hitH!==h){state.outline=null;state.hitW=w;state.hitH=h;}
  var pen=poll(state,m,now,d);
  if(!gain23){
    state.rubPoint=null;
    state.spin=0;state.rot=m.v.rotationDeg;
    if(state.until>now)state.cancel=state.until;
  }
  if(state.erased19)return;
  state.outline=null;
  if(state.faceDemo&&(time>=16.8||pen||state.request))state.faceDemo=false;
  if(state.demo&&(time>=30||pen)){
    state.demo=false;
    if(!pen){state.rising=now;state.level=1;}
    else if(state.demoDepth22>0)state.hide=smooth(state.demoDepth22);
  }
  if(!state.demo){
    state.lastDocHeight=m.v.docHeight;
    notice18(state,now);
    dive(state,now,pen);
    sleepCycle(state,now,pen,m.v.rotationDeg);
    gate(state,now);
    feel18(state,now,pen);
    if(state.away&&state.depth>=1){
      if(!state.cleared){call("overlay.clear");state.cleared=true;}
      return;
    }
    state.cleared=false;
    // Limit the visible leap after a slow sandbox call. Recover small time debt progressively.
    var raw=Math.max(0,(now-state.last)/1000),debt=raw>.32?0:state.debt22||0;
    var cap=state.resume27?.145:state.nap?.22:state.school?.073:.092;state.resume27=false;
    var dt=Math.min(raw+Math.min(debt,.008),cap);
    state.debt22=raw>.32?0:clamp(debt+raw-dt,0,.055);
    while(dt>0){var delta=Math.min(.04,dt);step(state,delta,pen);dt-=delta;}
  }
  if(!gain23)return;
  if(gain23>=1||state.request&&state.request!==state.handled)speech(state,now);
  var body=shape(w,h,time,state.seed,state.demo,state),fish=minnows(state,d).concat(body),cmds=[];
  contain26(body,w,h);
  state.outline=[];
  for(var q=state.loot&&state.returnTime<8.29?2:0;q<body.length;q++){
    var part=body[q];
    if(part.color.slice(3)!=="000000"||parseInt(part.color.slice(1,3),16)<40)continue;
    var flat=[];
    for(var f=0;f<part.pts.length;f++)flat.push(Math.round(m.left+part.pts[f][0]),Math.round(m.top+part.pts[f][1]));
    state.outline.push(flat);
  }
  for(var j=0;j<fish.length;j++){
    var path=fish[j],points=[];
    var prec=1000;
    for(var i=0;i<path.pts.length;i++){
      var a20=m.pt(path.pts[i][0],path.pts[i][1]);
      if(m.s<100){a20[0]=Math.round(a20[0]*prec)/prec;a20[1]=Math.round(a20[1]*prec)/prec;}
      points.push(a20);
    }
    cmds.push({type:"path",fill:true,closed:true,points:points,color:path.color,strokeWidth:Math.max(.25,Math.min(32,path.width/m.s))});
  }
  dialogue(state,now,m,d,cmds);
  if(!cmds.length){if(!state.empty20)call("overlay.clear");state.empty20=true;return;}
  if(gain23<1||state.opacity27<1){
    if(gain23<.2)state.outline=null;
    for(var u=0;u<cmds.length;u++){
      // Keep text legible. Apply after hit testing, including the catch and shoal.
      var rgba=cmds[u].color,alpha27=gain23*(u<fish.length?state.opacity27:1);
      if(rgba&&rgba.length===9)cmds[u].color="#"+("0"+Math.round(parseInt(rgba.slice(1,3),16)*alpha27).toString(16)).slice(-2)+rgba.slice(3);
    }
  }
  call("overlay.set",{commands:cmds,clear:true});
  state.empty20=false;state.viewBlank23=false;state.sent25=true;
}
function read(){var r=call("store.get",{key:"swap16"});return JSON.parse((r&&r.value!==undefined?r.value:r)||"null");}
function save(c){call("store.set",{key:"swap16",value:JSON.stringify(c)});}
function panel(ctx){
  var msg="";
  try{
    var now=Date.now(),c=read(),mode=["move","wakeText"].indexOf(ctx.action);
    if(c&&c.dead19)return revival19(c,ctx.action,now);
    if(["pace20","quiet20","hunt20","eco20","alpha27"].indexOf(ctx.action)>=0){
      c=c||{id:0,beat:0};
      if(ctx.action==="pace20")c.pace20=((c.pace20||0)+1)%3;
      else if(ctx.action==="alpha27")c.alpha27=((c.alpha27||0)+1)%4;
      else c[ctx.action]=!c[ctx.action];
      save(c);
    }
    var opts=options20(c);
    var kao=!c||c.kao!==false;
    if(ctx.action==="face"){kao=!kao;c=c||{id:0,beat:0};c.kao=kao;save(c);}
    if(ctx.action==="hide"){cancelWatch20(c);save(copy20({id:0,beat:0,stop26:now,kao:kao,habit:c&&c.habit},opts));call("overlay.clear");c=null;}
    if(ctx.action==="faces17"||ctx.action==="sleep"||ctx.action==="hunt"||ctx.action==="catch"||ctx.action==="show"||ctx.action==="demo"||mode>=0){
      if(ctx.action!=="show"&&c&&c.id&&now-c.beat<3500&&!c.pending25){
        c.next26={name:ctx.action,at:ctx.ticket25||now};save(c);
        // A busy host can skip the next animation tick. Only rescue an unconsumed request.
        try{after19(430,{rescue26:c.next26.at,id:c.id});}catch(ignore){}
      }
      else{
        cancelWatch20(c);
        var recall=c&&c.id&&now-c.beat<2500?c.recall:null;
        c={recall:recall,habit:c&&c.habit,mode:mode,kao:kao,id:now,beat:now,until:mode>=0?now+4500:0};
        c.pending25=true;c.ticket25=ctx.ticket25||now;c.applied26=c.ticket25;
        copy20(c,opts);save(c);tick({spawn21:!!c.pending25,mem:recall||undefined,faceDemo:ctx.action==="faces17",play:ctx.action==="sleep",ask:ctx.action==="hunt",preview:ctx.action==="catch",id:c.id,last:now,start:now,swim26:ctx.action==="demo"?1:0,side26:1,seed:Math.floor(Math.random()*1e8)+1});
      }
    }
    msg=c&&now-c.beat<2500?(c.noPen?"巡游中，未读取到笔迹接口":"巡游中"):"点开始巡游";
  }catch(e){msg=String(e.message||e);}
  return {tree:{title:"旁观者·弧鲨",items:[
    {type:"button",id:"face",label:kao?"自动交替 → 仅锯齿嘴":"仅锯齿嘴 → 自动交替"},
    {type:"button",id:"faces17",label:"试看 14 种侧脸"},
    {type:"button",id:"show",label:"自由巡游"},
    {type:"button",id:"revive19",label:"被擦掉？看广告复活"},
    {type:"button",id:"demo",label:"动作演示后自由巡游"},
    {type:"button",id:"sleep",label:"试看打盹"},
    {type:"button",id:"hunt",label:"试看追鱼（停笔时）"},
    {type:"button",id:"catch",label:"叼鱼归来 · 鼓腮"},
    {type:"button",id:"move",label:"试看 · 轻声短句"},{type:"button",id:"wakeText",label:"试看 · 手写尾迹"},
    {type:"button",id:"hide",label:"停止并隐藏"},
    {type:"text",label:"状态",value:msg}
  ]}};
}
function options20(c){c=c||{};return {alpha27:c.alpha27||0,pace20:c.pace20||0,quiet20:!!c.quiet20,hunt20:!!c.hunt20,eco20:!!c.eco20};}
function copy20(c,opts){for(var k in opts)c[k]=opts[k];return c;}
function state20(s){
  if(s.away||s.rising)return 1;
  if(s.school)return 2;
  if(s.nap||s.bed)return 3;
  return 0;
}
function delay20(s,c){
  if(s.errors)return 180;
  if(s.cleared)return 460;
  if(s.viewUntil23)return s.viewUntil23>=s.last?(c.eco20?75:56):(c.eco20?55:35);
  if(s.nap&&!s.play&&!s.twitch&&!s.look&&s.sleep>.98)return c.eco20?132:88;
  if(s.school||s.shock||s.stretch||s.faceDemo||s.demo||s.play||s.bed)return c.eco20?52:33;
  if(s.rising||s.until>s.last)return c.eco20?55:40;
  if(s.empty20)return 80;
  if(c.eco20)return 72;
  // Keep the brush budget stable across short lifts. A longer idle opens up the faster cadence.
  if(s.pen&&(s.pen.down||s.last-s.pen.when<1200)&&!s.rubber)
    return 50+Math.round(7*(1-smooth((s.speed-4)/12)));
  var intensity=smooth((s.speed-5)/23);
  return Math.round(56-20*intensity-3*Math.min(1,Math.abs(s.banking||0)));
}
function fail25(c,e){
  cancelWatch20(c);
  c.id=0;c.beat=0;delete c.pending25;
  var err=String(e.message||e);
  c.error25=/denied|permission/i.test(err)?"请检查文档信息和图层读取权限":/canvas view unavailable/i.test(err)?"请打开画布后重试":err.slice(0,100);
  c.errorAt25=Date.now();save(c);
  try{call("overlay.clear");}catch(ignore){}
}
function tick(s){
  if(s&&s.cancel21){
    var pending=read();
    if(pending&&pending.dead19&&pending.ad19===s.cancel21&&Date.now()-pending.ad19<6000)
      revival19(pending,"hide",Date.now());
    return;
  }
  if(s&&s.ui20){
    if(s.ticket25&&s.ui20!=="show"){
      var prev26=read();
      if(prev26&&(prev26.stop26>=s.ticket25||prev26.applied26>=s.ticket25||prev26.next26&&prev26.next26.at>=s.ticket25))return;
    }
    if(s.ui20==="show"&&s.ticket25){
      var prior=read();
      if(prior&&(prior.stop26>=s.ticket25||prior.ticket25===s.ticket25||prior.dead19||prior.id>s.ticket25))return;
    }
    if(["show","face","hide","hunt","sleep","catch","faces17","move","wakeText","demo","revive19","pace20","quiet20","hunt20","eco20","alpha27"].indexOf(s.ui20)>=0)panel({action:s.ui20,ticket25:s.ticket25});
    return;
  }
  if(s&&(s.ready19||s.reel19)){
    var old=read();if(!old||!old.dead19)return;
    if(s.ready19===old.dead19&&!old.ad19)status19("可看广告复活");
    if(s.reel19&&old.ad19===s.reel19)reel19(old,Date.now());
    return;
  }
  if(!s||!s.id)return;
  var c=read(),now=Date.now();
  if(!c||c.id!==s.id)return;
  // Replace a lost frame from the most recent moving pose, invalidating late callbacks.
  if(s.quick27){
    if(c.beat>s.last||s.last<now-1000)return;
    cancelWatch20(c);
    s.id=c.id=now;c.beat=0;s.quick27=false;s.recoverAt20=0;
    s.last=Math.max(s.last,now-145);s.resume27=true;
    save(c);
  }
  if(s.stale26){
    if(s.stale26!==c.beat||now-c.beat<4000||!c.pose26||c.dead19||c.pending25)return;
    if(!(call("overlay.get").commands>0))return;
    cancelWatch20(c);
    s=c.pose26;s.id=c.id=now;s.last=now;s.start=now;s.mem=c.recall||undefined;
    s.seed=Math.floor(Math.random()*1e8)+1;s.depth=0;s.hide=0;s.decide=0;s.goal=0;
    c.beat=0;delete c.pose26;save(c);
  }
  if(s.rescue26){
    if(!c.next26||c.next26.at!==s.rescue26)return;
    cancelWatch20(c);
    s=c.pose26||{spawn21:true};delete c.pose26;s.id=c.id=now;s.last=now;s.start=now;s.mem=c.recall||undefined;
    s.seed=Math.floor(Math.random()*1e8)+1;c.beat=0;save(c);
  }
  // A scheduled script may be skipped when the host is busy. A second,
  // infrequent checkpoint can resume this tour, never an old generation.
  if(s.back20){
    if(s.back20!==c.watch20)return;
    if(now-c.beat<2750){
      var retry20=after19(3100-(now-c.beat),s);
      if(retry20){c.watchJob20=retry20.jobId;save(c);}return;
    }
    c.watchJob20=null;
    s.id=c.id=now;s.last=now;s.seq=null;s.pen=null;s.rubPoint=null;
    s.outline=null;s.back20=0;c.beat=0;save(c);
  }
  // Consume the most recent preview in the live loop, retaining the spine and speed.
  var change26=c.next26;
  if(change26){
    var action26=change26.name;
    c.applied26=change26.at;delete c.next26;
    c.mode=["move","wakeText"].indexOf(action26);c.until=c.mode>=0?now+4500:0;
    s.start=now;s.decide=0;s.goal=0;s.due=0;s.retry=action26==="sleep"?0:now+20000;
    s.faceDemo=action26==="faces17";s.ask=action26==="hunt";s.play=action26==="sleep";
    s.preview=action26==="catch";s.swim26=action26==="demo"?s.age+1:0;s.side26=s.k<0?-1:1;
    s.away=false;s.rising=0;s.loot=false;s.previewMeal26=false;s.level=0;s.depth=0;s.hide=0;
    s.focus=null;s.school=null;s.nap=0;s.bed=0;s.waking=0;s.sleep=0;s.twitch=0;
    s.full=0;s.demo=false;s.cleared=false;s.until=0;s.sayAt=0;
    if(s.mem){s.mem.search=0;s.mem.finding=0;s.mem.retryNap=0;}
  }
  s.habit=s.habit||c.habit||{short:0,long:0};
  s.opacity27=[1,.75,.5,.3][c.alpha27||0];
  s.pace20=[1,.72,1.22][c.pace20||0];s.quiet20=!!c.quiet20;s.noHunt20=!!c.hunt20;
  s.request=c.until;s.requestMode=c.mode;s.kao=c.kao!==false;
  try{draw(s,now);if(s.erased19){vanish19(s,c,now);return;}s.errors=0;}
  catch(e){
    s.errors=(s.errors||0)+1;
    if(s.errors>5){fail25(c,e);return;}
  }
  if(c.pending25){
    if(s.sent25){delete c.pending25;c.beat=now;c.scene20=null;}
    else if(now-s.start>3600){fail25(c,"画布尚未就绪，请等视图稳定后重试");return;}
  }
  s.last=now;
  var idx=state20(s),caught=s.school?s.school.hits:0;
  if(change26||now-c.beat>2050||c.scene20!==idx||c.hit20!==caught||s.mem&&s.mem.changed){
    if(c.scene20!==idx){c.scene20=idx;c.phase20=now;}
    c.hit20=caught;
    if(s.mem){
      s.mem.changed=false;
      var m=s.mem;
      c.recall={losses:m.losses,wakes:m.wakes,meals:m.meals,lossAt:m.lossAt,turn:m.turn,
        ate:m.ate,sated:m.sated,wakeAt:m.wakeAt};
    }
    c.habit=s.habit;c.beat=now;c.noPen=s.noPen;
    if(s.history)c.pose26={x:s.x,y:s.y,w:s.w,h:s.h,a:s.a,k:s.k,amp:s.amp,phase:s.phase,
      speed:s.speed,history:s.history,res:s.res,age:s.age,beatRate:s.beatRate,banking:s.banking,
      mood:0,escape:0,glide:0,targetTurn:0};
    if(!s.recoverAt20||now>=s.recoverAt20||c.scene20!==s.prev20||now>c.watch20+350){
      s.prev20=c.scene20;
      c.watch20=now;
      s.recoverAt20=now+1900;
      var recovery={};
      for(var field in s)if(field!=="outline"&&field!=="pen"&&field!=="rubPoint")recovery[field]=s[field];
      recovery.back20=now;recovery.spare27=null;
      cancelWatch20(c);
      try{var j20=after19(3100,recovery);if(j20)c.watchJob20=j20.jobId;}catch(ignore){}
    }
    save(c);
  }
  // Keep one short-lived spare while moving. Do not write the preferences file every frame.
  var ms27=delay20(s,c);
  if(!s.spare27||now-s.spareAt27>=110||s.cleared||s.viewUntil23){
    if(s.spare27){
      try{call("jobs.cancel",{jobId:s.spare27});}
      catch(ignore){s.noSpare27=true;s.id=c.id=now;save(c);}
      s.spare27=null;
    }
    if(!s.noSpare27&&!s.cleared&&!s.viewUntil23&&!s.errors&&!s.nap&&c.watchJob20){
      var spare={};
      for(var k27 in s)if(k27!=="outline"&&k27!=="rubPoint"&&k27!=="track27")spare[k27]=s[k27];
      spare.quick27=true;
      try{var timer27=after19(Math.max(280,ms27+205),spare);
        if(timer27){s.spare27=timer27.jobId;s.spareAt27=now;}
      }catch(ignore){}
    }
  }
  try{after19(ms27,s);}
  catch(e){if(!c.watchJob20)fail25(c,e);}
}
function main(){}
