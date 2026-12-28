# Defter

A Windows notebook for writing, organizing and revisiting ideas. Keep tasks and attachments next to the paragraphs they belong to, collapse long sections and recover an earlier draft without overwriting the current one.

[Download for Windows x64](https://github.com/dogukanydrm/defter/releases/latest) · [Release history](CHANGELOG.md) · [Build and test](docs/setup.md) · [Türkçe](README.tr.md)

![Defter showing a sample travel notebook with folders and collapsible sections](docs/desktop.png)

*Illustrative English translation of the Turkish interface. All notes are fictional.*

## Get started

1. Download the Windows ZIP from Releases. Extract the entire folder and open **Defter.exe**. Keep the files together.
2. Select **Yeni not** to write. Use **Klasörler** to group notes or pin a favorite.
3. Open **Geçmiş** to inspect up to 30 previous saves. Restore a version as a separate copy.

The package includes the .NET runtime and needs Microsoft Edge WebView2 Runtime. It is unsigned. No account or network connection is required for writing.

## Back up and restore

Choose **Yedekle ve geri yükle → Yedeği hazırla → Dosyayı indir**. Keep the JSON file somewhere private. It contains unencrypted notes and attachments. Previous revisions and appearance preferences stay in the app.

To restore, choose the JSON file in the same panel, review the preview, select the notes and their folders or choose **Tümünü seç**, confirm and click **Seçilenleri kopyala**. Defter adds copies and keeps existing notes intact. Verify your files before removing any data.

## Inside the app

The Windows shell uses C# and WebView2. The editor uses React, TypeScript and Tiptap. Dexie stores notes, revisions and attachments in IndexedDB. [Storage and limitations](docs/architecture.md) · [Verification](docs/verification.md)

<details>
<summary>Narrow editor layout</summary>

<img src="docs/mobile.png" width="320" alt="Fictional itinerary in the narrow editor layout">

</details>
