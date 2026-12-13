(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ColorSwatches=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const names={
    black:'#202020',white:'#f4f3ef',ivory:'#f3e7cf',cream:'#f1e5c9',beige:'#d4bd9e',nude:'#d8ad98',
    tan:'#b88a61',khaki:'#a99a67',brown:'#875431',chocolate:'#653e27',coffee:'#714b36',camel:'#bd9467',taupe:'#928174',
    red:'#ce3340',burgundy:'#792d39',wine:'#7c3349',maroon:'#772c36',pink:'#e38fae',rose:'#ce6e88',blush:'#e8a9a3',
    orange:'#e68c3e',coral:'#ea806e',peach:'#f3b699',yellow:'#e8c745',mustard:'#bc8a2a',gold:'#c49b47',champagne:'#e6cc9c',
    green:'#4c916b',olive:'#80894c',sage:'#93a68d',mint:'#a5d5bf',emerald:'#228458',lime:'#a6c343',teal:'#368d8b',
    blue:'#4273bc',navy:'#243d6e',sky:'#92c5e4',cyan:'#4ebcca',turquoise:'#40b8b1',aqua:'#72c9cb',
    purple:'#8751a6',lavender:'#b8a4d5',lilac:'#c09bd0',violet:'#8653bd',plum:'#774772',
    gray:'#929292',grey:'#929292',silver:'#babdc2',charcoal:'#4e4f52',offwhite:'#eee9de',multicolor:null,
    '黑色':'#202020','白色':'#f4f3ef','米色':'#d4bd9e','棕色':'#875431','褐色':'#875431','咖啡色':'#714b36',
    '红色':'#ce3340','粉色':'#e38fae','橙色':'#e68c3e','黄色':'#e8c745','绿色':'#4c916b','蓝色':'#4273bc',
    '深蓝色':'#243d6e','紫色':'#8751a6','灰色':'#929292','银色':'#babdc2','金色':'#c49b47','香槟色':'#e6cc9c'
  };
  const normalize=v=>String(v??'').trim().toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ');
  const validHex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const hex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
  function reference(value){
    const n=normalize(value).replace(/^colou?r\s*:?\s+/, '').replace(/\s+colou?r$/, '');
    if(Object.hasOwn(names,n))return names[n];
    if(n==='off white')return names.offwhite;
    if(n==='rose gold')return '#c88f7d';
    if(n==='navy blue')return names.navy;
    if(n==='sky blue')return names.sky;
    if(n==='olive green')return names.olive;
    if(['light green','pale green','lightgreen','浅绿色','浅绿','淡绿色'].includes(n))return '#b7d28b';
    if(['dark green','deep green','darkgreen','深绿色','深绿'].includes(n))return '#356a40';
    const m=n.match(/^(light|pale|baby|dark|deep|bright|royal|dusty|pastel)\s*(\w+)$/);
    if(!m||!Object.hasOwn(names,m[2])||!validHex(names[m[2]]))return null;
    const weight=['light','pale','baby','pastel'].includes(m[1]) ? .38 :['dark','deep'].includes(m[1]) ? -.35 : 0;
    const c=rgb(names[m[2]]);
    return hex(...c.map(v=>weight>0?v+(255-v)*weight:v*(1+weight)));
  }
  const isColorOption=name=>/^(?:colou?r|colou?r name|颜色|顏色)$/i.test(String(name||'').trim());
  const isSwatch=(value,manual)=>!!reference(value)||validHex(manual);
  const isColorGroup=(name,options)=>options.length>0&&options.every(o=>isSwatch(o.value,o.swatch));
  const swatchField=slot=>({1:'size_swatch_color',2:'swatch_color',3:'style_swatch_color'})[slot];
  const swatchKey=(slot,value)=>(slot===1?'size:':slot===3?'style:':'')+normalize(value);
  function hsl(r,g,b){
    r/=255;g/=255;b/=255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
    let h=0,s=0;
    if(d){
      s=d/(1-Math.abs(2*l-1));
      h=60*(max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4);
      if(h<0)h+=360;
    }
    return [h,s,l];
  }
  function similarity(sample,target,label){
    const [h,s,l]=hsl(...sample),[th,ts,tl]=hsl(...target);
    const dh=Math.min(Math.abs(h-th),360-Math.abs(h-th))/180;
    // Neutral targets use brightness instead of unreliable hue.
    if(Math.max(...target)-Math.min(...target)<25){
      const spread=(Math.max(...sample)-Math.min(...sample))/255;
      if(spread>.18||Math.abs(l-tl)>.32)return 0;
      return Math.max(0,1-1.9*Math.abs(l-tl)-1.3*spread);
    }
    const shade=normalize(label);
    // Green fabrics range from lime/olive to teal; for shade names,
    // use brightness to distinguish the options without discarding olive hues.
    const lightGreen=/^(light|pale|baby|pastel)\s*green$|^浅绿|^淡绿/.test(shade);
    const darkGreen=/^(dark|deep)\s*green$|^深绿/.test(shade);
    if(lightGreen||darkGreen){
      if(h<55||h>185||s<.13||(lightGreen&&l<.46)||(darkGreen&&l>.68))return 0;
      return Math.max(0,1-.85*dh-.35*Math.abs(s-ts)-1.35*Math.abs(l-tl));
    }
    if(s<.14||dh>.23||Math.abs(l-tl)>.43)return 0;
    return Math.max(0,1-1.65*dh-.38*Math.abs(s-ts)-.7*Math.abs(l-tl));
  }
  function choose(images,label){
    const ref=reference(label);
    if(!ref)return null;
    const target=rgb(ref);
    let best=null;
    for(const image of images){
      if(!image?.data)continue;
      const {data,width,height}=image,bins=new Map();
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        // Avoid the border, and favor central garment pixels over the background.
        if(x<width*.08||x>width*.92||y<height*.08||y>height*.92)continue;
        const i=(y*width+x)*4;
        if(data[i+3]<200)continue;
        const c=[data[i],data[i+1],data[i+2]], match=similarity(c,target,label);
        if(match<.3)continue;
        const k=c.map(v=>Math.floor(v/24)).join(',');
        const dx=(x-width/2)/width,dy=(y-height/2)/height;
        const w=match*match*Math.max(.2,1-2*(dx*dx+dy*dy));
        const b=bins.get(k)||{weight:0,count:0,sum:[0,0,0]};
        b.weight+=w;b.count++;c.forEach((v,j)=>b.sum[j]+=v*w);bins.set(k,b);
      }
      for(const b of bins.values()){
        if(b.count<Math.max(3,width*height*.007))continue;
        const score=b.weight/(width*height);
        if(!best||score>best.score)best={score,color:hex(...b.sum.map(v=>v/b.weight))};
      }
    }
    return best?.color||null;
  }
  function loadImage(url){
    return new Promise((resolve,reject)=>{
      const img=new Image();let settled=false;
      const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(img);};
      const timer=setTimeout(()=>finish(new Error('Photo load timed out')),9000);
      img.crossOrigin='anonymous';img.onload=()=>finish();img.onerror=()=>finish(new Error('Photo pixels unavailable'));img.src=url;
    });
  }
  const sampleCache=new Map();
  function sampleImage(url){
    // Use a smaller rendering of the same Cloudinary photo for faster analysis.
    const sampleUrl=/^https:\/\/res\.cloudinary\.com\//i.test(url)
      ?url.replace(/(\/image\/upload\/[^/]*?)\bw_\d+(?=,|\/)/,'$1w_144'):url;
    if(!sampleCache.has(url))sampleCache.set(url,loadImage(sampleUrl).then(img=>{
      const canvas=document.createElement('canvas');canvas.width=72;canvas.height=72;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0,72,72);
      return ctx.getImageData(0,0,72,72);
    }).catch(()=>null));
    return sampleCache.get(url);
  }
  async function extract(urls,labels,onUpdate){
    const colors=Object.create(null),samples=[];
    const unique=[...new Set(urls)].slice(0,32);
    for(let i=0;i<unique.length;i+=4){
      samples.push(...(await Promise.all(unique.slice(i,i+4).map(sampleImage))).filter(Boolean));
      for(const label of labels){const c=choose(samples,label);if(c)colors[label]=c;}
      if(onUpdate)onUpdate({...colors});
    }
    return colors;
  }
  return {reference,normalize,validHex,isColorOption,isSwatch,isColorGroup,swatchField,swatchKey,choose,loadImage,extract,hex};
});
