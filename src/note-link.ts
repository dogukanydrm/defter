import {Mark} from '@tiptap/core';
import {isNoteId} from './rich-text';
export const NoteLink=Mark.create({name:'noteLink',inclusive:false,
  addAttributes(){return {noteId:{default:null,parseHTML:element=>element.getAttribute('data-note-id')}};},
  parseHTML(){return [{tag:'a[data-note-id]',getAttrs:node=>isNoteId((node as HTMLElement).getAttribute('data-note-id')??'')?{}:false}];},
  renderHTML({mark}){const id=mark.attrs.noteId;return ['a',{'data-note-id':id,href:`#note/${id}`,class:'note-link'},0];},
});
