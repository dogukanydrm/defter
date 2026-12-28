export const officeTypes={doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
export const isOffice=(mime:string)=>Object.values(officeTypes).includes(mime);
export const attachmentAccept='image/jpeg,image/png,image/webp,application/pdf,.doc,.docx,.ppt,.pptx';
export function officeMime(bytes:Uint8Array){
 if(bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===3&&bytes[3]===4){
  const names=new TextDecoder('latin1').decode(bytes);
  if(!names.includes('[Content_Types].xml')||names.toLowerCase().includes('vbaproject'))return null;
  if(names.includes('word/document.xml')&&!names.includes('ppt/presentation.xml'))return officeTypes.docx;
  if(names.includes('ppt/presentation.xml')&&!names.includes('word/document.xml'))return officeTypes.pptx;
 }
 if(Array.from(bytes.slice(0,8)).join(',')==='208,207,17,224,161,177,26,225'){
  const streams=new TextDecoder('utf-16le').decode(bytes);
  if(streams.includes('EncryptedPackage'))return null;
  if(streams.includes('WordDocument'))return officeTypes.doc;
  if(streams.includes('PowerPoint Document'))return officeTypes.ppt;
 }
 return null;
}
