// No enviar el nombre original ni metadatos EXIF. Solo JPG reencodificado en memoria.
export async function prepararFotoIdentificacion(file) {
  if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Selecciona una fotografía JPG, PNG o WebP.');
  if (file.size > 15*1024*1024) throw new Error('La foto debe pesar menos de 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('No se pudo leer la foto.'));image.src=url;});
    if(Math.min(img.width,img.height)<250||Math.max(img.width,img.height)<500)throw new Error('Toma una fotografía más clara, sin recortar los datos necesarios.');
    const scale=Math.min(1,1800/Math.max(img.width,img.height));
    const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
    if(Math.min(canvas.width,canvas.height)<250)throw new Error('La proporción de la fotografía no es adecuada.');
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    try {for(const quality of [.88,.79,.68,.55,.43]){const data=canvas.toDataURL('image/jpeg',quality);if((data.length-23)*3/4<=900*1024)return data;}throw new Error('No fue posible reducir la fotografía. Intenta nuevamente.');}
    finally{canvas.width=0;canvas.height=0;}
  } finally { URL.revokeObjectURL(url); }
}
