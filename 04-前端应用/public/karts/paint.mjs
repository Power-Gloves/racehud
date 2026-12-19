export const kits=[
 ['原版','23558b 161c27 f3b500',''],
 ['Tony Kart','faf9f1 00804b c41423','TONY / KART'],
 ['Kosmic','171d41 ffffff ec5878','KOSMIC'],
 ['LN Kart','1239a2 e1ff04 3b70d3','LN KART'],
 ['CS55','1c1d21 fa3020 ffc928','CS55'],
 ['Redspeed','ed2418 211819 fffff4','REDSPEED'],
 ['Exprit','faf8f3 163599 ff4216','EXPRIT'],
 ['Gillard','e11b12 19181c ffd230','GILLARD'],
 ['EOS','78b1db ff6c18 18243b','EOS']]
export function part(name){
 return name.includes('Sticker')&&name.startsWith('07_')?(name.includes('Nassau')?'nose':name.includes('Nosecone')?'front':'side'):''
}
export function uv(type,x,y,z){
 if(type==='nose')return [.5+x/.32,(.958-z)/.65]
 if(type==='front')return [.5+x/1.24+Math.sign(x)*Math.max(0,Math.abs(x)-.44)*(.85-z)*1.45,(y+.02+.34*(1.008-z))/.314]
 return [.5+(x>0?-1:1)*(z+.108)/.66,(y+.006+.58*(.678-Math.abs(x)))/.263]
}
export function paint(c,k,type){
 const f=type==='front',s=type==='side',n=type==='nose',w=f?1160:s?660:320,h=f?314:s?263:650
 const [base,a,b]=kits[k][1].split(' ').map(x=>'#'+x),white='#fffef6',black='#131722'
 c.width=w*2;c.height=h*2;let g=c.getContext('2d');g.scale(2,2)
 function rect(color,x,y,W,H){g.fillStyle=color;g.fillRect(x,y,W,H)}
 function line(color,t,path){g.strokeStyle=color;g.lineWidth=t;g.beginPath();g.moveTo(path[0],path[1]);for(let i=2;i<path.length;i+=6)g.bezierCurveTo(...path.slice(i,i+6));g.stroke()}
 function dot(x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,7);g.fill()}
 function star(x,y,r,color){g.beginPath();for(let j=0;j<10;j++){let p=j*Math.PI/5,t=j%2?r*.42:r;g.lineTo(x+Math.sin(p)*t,y-Math.cos(p)*t)}g.closePath();g.fillStyle=color;g.fill()}
 rect(base,0,0,w,h)
 if(k===1){
  for(let i=-50;i<w/8+60;i++){
   let x=w/2+i*8,r=x-w/2,v=Math.sign(r)*Math.exp(-(((Math.abs(r)-325)/120)**2))*85
   line(i%5===0?b:a,2.9,s?[-10,i*10,220,i*10-27,480,i*10+20,690,i*10+111]:n?[x,-10,x,220,x+r*.67,360,x+r*1.28,670]:[x,-10,x,107,x+v*.75,174,x+v,330])
  }
  if(n){g.fillStyle=base;g.beginPath();g.moveTo(160,460);g.lineTo(94,199);g.lineTo(226,199);g.fill()}
 }else if(k===2){
  for(let j=0;j<h/12;j++)for(let i=0;i<w/12;i++){
   const x=i*12+(j%2)*6,y=j*12,p=s?(1-x/w):n?(1-y/h):Math.abs(x/w-.5)*2
   star(x,y,1+6*p,j%6===0?'#f9b6bf':white)
  }
  if(s){dot(465,147,156,white);star(460,149,95,b);star(460,149,85,base)}
  if(f)for(let x of [0,w])dot(x,h-40,245,white)
 }else if(k===3){
  for(let j=-1;j<12;j++)for(let i=-1;i<18;i++){
   g.save();g.translate(i*78+(j%2)*39,j*71);g.rotate(Math.sin(i*5+j*7)*3)
   line((i+j)%4?a:b,14,[-36,-23,40,-60,31,26,0,14,-26,2,-1,-19,13,2]);g.restore()
  }
  if(n)line(b,18,[0,50,90,170,130,158,160,194,193,158,230,170,320,50])
 }else if(k===4){
  if(s){rect(a,0,0,w,263);line(base,185,[180,-60,220,130,440,190,710,200]);line(b,5,[120,-20,215,198,504,285,690,300])}
  else for(let sign of [-1,1]){
   let p=[w/2+sign*(n?120:510),-10,w/2+sign*90,h*.2,w/2+sign*65,h*.6,w/2+sign*60,h+5]
   line(a,68,p);line(b,9,p.map((t,i)=>i%2?t:t-sign*29))
  }
 }else if(k===5){
  let grad=g.createLinearGradient(0,0,n?0:w,n?h:0);grad.addColorStop(0,a);grad.addColorStop(.56,base);grad.addColorStop(1,s?white:a);rect(grad,0,0,w,h)
  if(!s)dot(w/2,h*.32,w*.33,base)
  for(let y=0;y<h;y+=6)line('#ff65595c',1.6,[0,y,w*.35,y+28,w*.66,y-37,w,y])
  if(!n)rect(a,0,h*.86,w,9)
 }else if(k===6){
  for(let x=0;x<w;x+=10)for(let y=0;y<h;y+=10)dot(x,y,1.1,'#d9c8bb')
  if(s)for(let i of [0,1,2]){let x=26+i*94;line(i===1?a:b,75,[x,0,x+30,96,x+110,220,x+199,280])}
  else for(let dir of [-1,1])for(let [off,t,col] of [[0,80,b],[48,38,a],[78,5,a]]){
   let x=w/2;line(col,t,[x+dir*(w*.55-off),0,x+dir*(w*.39-off),h*.58,x+dir*(w*.38-off),h*.64,x,h*(n?.69:.94)-off*.56])
  }
 }else if(k===7){
  if(s){rect(b,0,0,130,h);line(a,85,[152,-8,139,193,400,287,690,155]);line(white,14,[201,-5,283,158,492,191,680,85])}
  else for(let dir of [-1,1]){
   const x=w/2;let p=[x+dir*w*.48,-10,x+dir*w*.37,h*.86,x+dir*w*.12,h*.2,x,h*.63]
   line(b,n?88:105,p);line(a,n?76:92,p);line(white,5,p.map((t,i)=>i%2?t+25:t))
  }
 }else if(k===8){
  for(let i=0;i<w;i+=7)for(let j=0;j<h;j+=7){
   let u=Math.abs(i/w-.5)*2,v=j/h+.19*Math.cos(7*u),z=Math.sin(v*12+u*4)
   dot(i,j,1.6+1.6*Math.abs(z),z>.6?a:z<-.6?b:white)
  }
  if(n)line(white,29,[0,70,45,125,150,108,160,244,170,108,275,125,320,70])
 }
 function word(x,y,W,H){
  g.save();g.translate(x,y);g.transform(1,0,-.15,1,0,0)
  let bg=[1,2,6,7].includes(k)?white:k===3?base:black
  rect(bg,-W/2,-H/2,W,H)
  g.fillStyle=k===1?b:k===2?a===white?base:black:k===4?b:k===6?a:k===7?base:k===8?a:white
  if(k===1){g.strokeStyle=b;g.lineWidth=2;g.strokeRect(-W/2+2,-H/2+2,W-4,H-4)}
  g.font='900 '+(H*.77)+'px Arial, sans-serif';g.textAlign='center';g.textBaseline='middle'
  g.fillText(kits[k][2],0,H*.045,W*.93);g.restore()
 }
 if(s)word(k===2?218:390,144,220,49)
 if(f)for(let x of [131,w-131])word(x,155,117,27)
 return c
}
