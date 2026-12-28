export function previewPdf(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> /Contents 5 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> /Contents 6 0 R >>'];
 for(const color of ['1 0 0','0 0 1']){const stream=`${color} rg 20 20 260 360 re f\n`;objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);}
 let doc='%PDF-1.7\n';const offsets=[0];for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(doc));doc+=`${i+1} 0 obj\n${obj}\nendobj\n`;}const xref=Buffer.byteLength(doc);doc+=`xref\n0 7\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return Buffer.from(doc);
}

