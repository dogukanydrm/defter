import type {LocalAttachment} from './db';

export default function OfficePreview({file}:{file:LocalAttachment}){
  return <p>{file.name} dosyasını görüntülemek için kaydedip uyumlu bir ofis uygulamasında açın.</p>;
}
