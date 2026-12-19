export function ricPart(n){
 if(n==='64_Floor')return 'floor'
 if(!n.startsWith('07_')||!n.includes('Sticker'))return ''
 return n.includes('Nassau')?'nose':n.includes('Nosecone')?'front':n.includes('Left')?'left':'right'
}
export function ricUV(t,x,y,z){
 if(t==='floor')return [.5+x/.45,(z-.009)/.674]
 if(t==='nose')return [.5+x/.31,(.956-z)/.643]
 if(t==='front')return [.5+x/1.15,(y+.34*(1.008-z)+.013-.185*Math.abs(x))/.25]
 return [.5+(x>0?-1:1)*(z+.109)/.636,(y+.58*(.678-Math.abs(x))-.12*(z+.424))/.201]
}
