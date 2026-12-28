import {richTextIssue,plainText} from './rich-text';
import type { NoteContent } from './db';

// Count Unicode code points, matching Python/Pydantic rather than UTF-16 units.
export function noteIssue(note: NoteContent): string | undefined {
  if(note.richText){const issue=richTextIssue(note.richText);if(issue)return issue;if(plainText(note.richText)!==note.body)return 'Biçimli içerik ve düz metin uyuşmuyor.';}
  if ((note.kind==='folder'||note.kind==='group') && (!note.title.trim() || [...note.title].length>80)) return 'Klasör veya grup adı 1–80 karakter olmalı.';
  if ([...note.title].length > 10000) return 'Başlık 10.000 karakteri aşıyor. Başlığı kısalt.';
  if ([...note.body].length > 2000000) return 'İçerik 2.000.000 karakteri aşıyor. Metni ayrı notlara böl.';
  if (note.tags.length > 100) return 'Bir notta en fazla 100 etiket eşitlenebilir. Etiket sayısını azalt.';
  if (note.tags.some(tag => [...tag].length < 1 || [...tag].length > 40)) return 'Etiketler 1–40 karakter olmalı.';
}
