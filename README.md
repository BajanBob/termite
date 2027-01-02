# Termite

Termite reads, marks up and fills PDFs, writes Word documents, and includes **Kiosk**, a studio of AI agents and creative tools. It runs on Windows, Linux and Android, and as a page inside Claude.

## What it does

### PDF
- Open any PDF, including password-protected ones.
- Search the text, view thumbnails and bookmarks, zoom and rotate.
- Highlight, draw and add text, fill in forms, then save a copy.
- **Edit PDF** (new in 1.12): press Edit or E, click any line of text and change it in place. The original letters are removed from the page itself, not just covered, and the new text keeps a matching font, size and colour. Resize, bold, italicise, recolour or delete lines, or add new text anywhere. Any language works: letters the standard PDF fonts can't draw are added as sharp pictures.
- **Edit as Word** turns a PDF's text into an editable document.
- **All tools:**
  - **Organise:** organise pages (drag to reorder, rotate, cut, copy and paste, delete, duplicate, insert blank or from another PDF, extract), combine files, split, images to PDF, export as images.
  - **Edit:** cover and retype, add image, stamps (Approved, Paid, Confidential…), watermark, page numbers with headers and footers.
  - **Comment and mark up:** sticky notes, underline, strike out, squiggly and highlight on selected text (real PDF annotations), shapes and lines (rectangle, oval, line, arrow), and links to a web page or another page.
  - **Document:** create or edit bookmarks (nested), crop pages, edit properties (title, author, subject, keywords), flatten forms, Bates numbering, extract all text to .txt.
  - **Forms:** fill in form (every field in one list, with autofill from your details kept on this device, required fields flagged, optional flatten), make fillable (finds ____ lines and ☐ / [ ] boxes and turns them into fields, or place fields yourself), my details.
  - **Sign and protect:** fill and sign (draw, type or upload a signature), redact (true removal; pages are rebuilt), remove metadata, password protect (AES-256), remove password, reduce file size.
  - **Scan and review:** scan to text (on-device OCR, makes scans searchable or sends the text to Word mode), compare two PDFs, print.

### Word
Word mode has a Word-style ribbon with a **File** menu and eight tabs.

- **Edit menu:** undo, redo, cut, copy, paste, paste as plain text, paste and merge formatting, select all, find, replace, go to, spelling and grammar, spell check as you type, spelling language, your dictionary, fill in the blanks and format painter.
- **Spelling and grammar (F7, Home › Spelling or Review › Spelling & grammar):** a pane that walks through each mistake with suggestions: change, change all, ignore once, ignore all, add to dictionary. Grammar checks: repeated words, extra spaces, capital letters, "i" on its own, space before punctuation, "a" before a vowel. Works offline with built-in English (US and UK) dictionaries; add any language from a free Hunspell or LibreOffice dictionary. The desktop app can also use the computer's own spell checker in any language, and right-click shows spelling suggestions, cut, copy and paste.
- **File:** new, open, templates, save as Word (.docx), PDF, plain text, web page (.html) or Markdown, share, print and document properties (title, author, subject, keywords).
- **Home:** cut, copy and paste (keep formatting, merge formatting or text only, and a default for Ctrl+V), format painter, fonts and sizes with grow and shrink, bold, italic, underline, strikethrough, superscript, subscript, colour, highlight, change case, bullets, numbering, indents, alignment, line and paragraph spacing, borders, shading, checklists, sort, formatting marks (¶), styles (Title, Subtitle, Heading 1–4, Quote, Caption, Code), find and replace, go to, select all.
- **Insert:** cover pages, blank page, page break, tables, text box, pictures, shapes, icons, charts (column, bar, line, pie, doughnut), links, bookmarks, cross-references, comments, header and footer, page numbers, WordArt, drop cap, date and time, signature line, text from another file, equations, symbols and lines.
- **Design:** themes (fonts and heading colours), paragraph spacing for the whole document, templates, watermarks (preset or custom), page colour and page borders.
- **Layout:** margins, orientation, paper size (A3, A4, A5, B5, Letter, Legal, Tabloid, Executive, DL, C5 and No. 10 envelopes, or custom), columns, page, column and section breaks, hyphenation, paragraph indents and spacing, first-line and hanging indents, picture position and size, alt text, rotate, and table rows and columns.
- **References:** table of contents, footnotes, citations and bibliography (APA, MLA, Harvard, Chicago), captions with automatic numbers, table of figures and cross-references.
- **Mailings:** mail merge from a CSV or Excel list (or type one), edit and filter recipients, address block, greeting line, merge fields, preview each record, then merge to one document, one PDF, separate Word files or email messages. Also envelopes and label sheets (A4 and Letter sizes).
- **Review:** spell check, thesaurus (AI), word count, read aloud, translate, ✨ AI writing help, comments (new, delete, previous, next), **track changes** with accept and reject (saved as real Word revisions), markup views, compare two versions, restrict editing (read-only).
- **View:** read mode, print layout, web layout, outline, focus mode, navigation pane with search, page boundaries, gridlines, formatting marks, zoom (100%, page width, one page), dark page and full screen.

- **Forms and privacy:** Fill in (Home tab or File menu) finds ____ lines, [placeholders], {{fields}}, <<fields>> and ☐ boxes and fills them, with autofill from your details. Remove personal information clears properties, names and dates on comments and changes, and camera and location details in pictures.

### Forms, checks and working together (new in 1.20)

* **Create fillable forms:** All tools › Create fillable form (or Word › Review › Fillable form). Start blank, from a template, or on the open PDF, and place text boxes, tick boxes, choice buttons, lists, dates and signature lines.
* **PDF/A:** check a PDF and convert it to PDF/A-2b. Termite checks the main rules, not every rule of the standard; confirm with a validator such as veraPDF where it matters. Some files can only be converted by saving pages as pictures.
* **Accessibility checks** for PDF and Word, with one-press fixes. Termite cannot add tags to a finished PDF.
* **Co-authoring:** Word › Co-author. Edits are encrypted on your device (AES-256-GCM) and passed through a free public relay (broker.emqx.io), which has no uptime guarantee. You can enter your own MQTT-over-WebSocket relay. Not available inside Claude. Headers, footers and page settings are not shared.
* **Email and links:** email a PDF or Word document; addresses typed in Word become links; PDF tool to link addresses already on the page.
* Tracked formatting changes, editable Word shapes and charts, printing on Android, and an offline English thesaurus.
* **Windows signing:** if you own a code-signing certificate, add `WINDOWS_CERT_BASE64` and `WINDOWS_CERT_PASSWORD` as repository secrets and builds are signed.

### Slides, Flyers, Photo editor and more PDF tools (new in 1.19)

- **Slides**: layouts and themes, speaker notes, present full screen; opens and saves PowerPoint (.pptx), also PDF and pictures. Animations and some special effects in imported files aren't carried over.
- **Flyers**: posters, sale flyers, invitations, business cards, menus, certificates, newsletters and social posts.
- **Photo editor**: layers, remove a plain background, magic wand, eraser, crop, filters, drawing and text.
- **PDF (All tools)**: scan paper with the camera, PDF to Word, Excel or PowerPoint.

Termite's tools are its own; it is not affiliated with Adobe or Microsoft.

### Spreadsheets (new in 1.18)
- In **Word**, press **Spreadsheet** (or File › New spreadsheet), or just open an Excel (.xlsx/.xlsm), CSV/TSV or OpenDocument (.ods) file.
- **Formulas:** 150+ functions (maths, statistics, logic, text, lookup including XLOOKUP, dates, finance such as PMT, NPV and IRR), references across sheets, AutoSum, Insert function, a formula bar, F4 for $ references, click cells to add them to a formula, and an AI **Formula helper** that writes a formula from a description.
- **Formatting:** bold, italic, underline, strikethrough, font size, text and fill colours, alignment, wrap, merge and centre, borders, format painter, and number formats: number, **currency (every world currency)**, accounting, percent, dates and times shown the way your country writes them, scientific and text. Typing understands your locale (1.234,56 or 1,234.56; 31/12/2026 or 12/31/2026; £, €, $, ₦, ₹…).
- **Working with data:** fill handle with series (numbers, dates, months and weekdays in your language), insert and delete rows and columns (formulas adjust), sort, filter, remove duplicates, text to columns, drop-down lists, conditional formatting (rules, data bars, colour scales), find and replace, freeze panes, notes, links, several sheets with tab colours.
- **Charts:** column, bar, line, area, pie, doughnut and scatter, moved and resized on the sheet, and saved into the Excel file as pictures.
- **Templates:** budget, invoice, loan calculator with amortisation schedule, timesheet and to-do tracker.
- **Files:** save as Excel (.xlsx, with formulas, formats, merges, freeze panes, filters, lists and rules), CSV or PDF, print, share, send by WhatsApp or email, or put the selection into your Word document as a table. Your workbook is saved on the device as you go.

### Meeting minutes (new in 1.14)
- Press **Minutes** (top bar, or Word › Insert › Meeting minutes). Record the meeting, or import a recording or video (MP3, M4A, WAV, OGG, WEBM, MP4…).
- The transcript appears as the meeting goes, in any of 99 languages, already **auto-corrected**: filler words and stutters removed, punctuation and capitals fixed, spelling fixed, and names and terms you list (attendees, products, places, jargon) spelled correctly. **Polish with AI** fixes mis-heard words.
- **Speech engines:** Whisper on your device (private and free; the model downloads once, then works offline), or cloud engines for the best accuracy: Groq Whisper large-v3 (free key), OpenAI GPT-4o Transcribe, or Deepgram Nova-3, which also **finds the speakers automatically**.
- Tap who's speaking to label the transcript, and mark decisions, action items and highlights as they happen. Click any time to hear that moment.
- **Write the minutes:** summary, discussion by agenda item, decisions, action items (owner and due date) and next meeting, in the meeting's language or translated into another. Uses AI from Kiosk › AI settings when set up; otherwise drafts them on your device.
- Open in Word, save as Word or PDF, **send to WhatsApp** (the document plus a formatted summary, or the summary text alone), share anywhere, and keep the recording. Every meeting is kept on your device, and an interrupted recording is recovered.

### Member letters (new in 1.16)
- Press **Letters** (next to Share). Import a **letters pack** once: a .zip holding `index.json` and one PDF per group (for example per parish), one page per person in the same order as the index. It stays on your device.
- Browse by group or search a name, tap a person, and type their WhatsApp number and/or email (kept on this device).
- **WhatsApp**, **Email** or **Both**: in the Android app the person's own one-page letter goes straight into their WhatsApp chat, or into a new email with the address, subject and note filled in. Just press send. In a browser or inside Claude, the letter is saved and the chat or email opens for you to attach it.
- Edit the note for one person, or save it as the note for everyone (their name is filled in). Each name shows when it was sent.
- `index.json`: `{"parishes":[{"name":"St Andrew","file":"01.pdf","members":[{"first":"…","last":"…","addr":"…"}]}], "note":"Good day {first}, …", "subject":"…", "signoff":"…", "filePrefix":"…"}`

### Privacy: remove metadata
- **Remove metadata** from the open PDF (author, title, software, dates, XMP, editing history, names and dates on comments, scripts, attached files; optionally comments) or Word document.
- **Remove metadata from files:** clean any number of PDF, Word, Excel, PowerPoint, JPG and PNG files at once; clean copies end in "(clean)".
- **Always remove metadata when saving** (PDF › More, or Word › File): every PDF, Word file and picture you save or share is cleaned automatically.
- It all runs on your device; nothing is uploaded.

Everything saves into real Word files: tracked changes, comments, footnotes, bookmarks, merge fields, watermarks, page colour and borders, column breaks, paragraph borders and shading, and document properties. Print works in the Windows and Linux apps.

### Kiosk
- **Scanner** (new in 1.17): scan QR codes and barcodes (QR, Micro QR, Data Matrix, Aztec, PDF417, EAN/UPC, ISBN, Code 128/39/93, ITF, Codabar, DataBar…) with the camera, from pictures, or from the PDF you have open. Termite shows what's inside and what you can do with it: links (with warnings for shorteners, look-alike addresses, insecure and download links), Wi-Fi networks, contact cards, calendar events, emails, phone numbers, places, payment codes, products (with the registering country) and books. Keep a history, export it, and **make your own codes** (QR with colours and a caption, Data Matrix, Aztec, PDF417, EAN, UPC, Code 128…). Decoded on your device with ZXing.
- **Key Maker** (new in 1.17): strong passwords (8–128 characters, with a strength meter), easy-to-remember **passphrases** in 10 languages, **AES-128/192/256 keys** (also from a password, with PBKDF2), **RSA 2048/3072/4096 key pairs** for encrypting or signing (PEM and SSH formats, with fingerprint), and **Lock text**: lock a message with a password (AES-256-GCM) and send it by WhatsApp or email. Everything comes from the device's secure random generator and is never saved or sent.
- **Mavis Scribe** (new in 1.13): take or choose a picture and Mavis looks at it, then writes a descriptive essay, short story, film script (screenplay format), video or voice-over script, poem, social post, news report, listing or caption from it, in any language and tone. She also makes a **cinematic picture** to match: film-graded on your device for free (blockbuster, golden hour, noir, vintage, neon or movie poster, with the title on it), or a new AI image with Venice AI or Google Gemini. Send it all by **WhatsApp or email** as a PDF, Word document or picture, or save it.
| Studio | What it does |
|---|---|
| **Harry the Accountant** | A spreadsheet with an agentic AI accountant. Give him Excel, CSV, PDF or Word files and an instruction. He plans the work, builds the workbook with real formulas, checks the results and fixes errors. There are 90+ functions, including PMT, NPV, IRR, RATE, FORECAST, XLOOKUP and SUMIFS. It opens and saves .xlsx and CSV, makes charts, forecasts (it tests several methods on your recent data and picks the most accurate) and flags unusual numbers. |
| **Financial Analysis** | Ready-made, formula-driven models: loans and mortgages, investment appraisal (NPV, IRR, payback), break-even, ratio analysis, budget vs actual, a 12-month cash flow and depreciation. |
| **Pitch Deck Agent** | An investor-ready deck you can edit, saved as PowerPoint with speaker notes, or as PDF. |
| **Brochure Agent** | A print-ready A4 tri-fold brochure with your photo and logo. |
| **Business Plan Writer** | Outlines the plan, writes each section, builds 3-year projections in Harry, and opens the plan in Word mode. |
| **Picture Editor** | Crop, rotate, flip, resize, adjust, apply looks, auto-enhance, add text and drawing, and get AI captions inside Claude. |
| **Jingle & Music Studio** | Lyrics, chords and melody played by a built-in band (synth, bass, drums, steel pan), saved as WAV. |
| **VoiceOver** | Write a script (or have AI write it), pick a voice style (deep and cinematic, warm, broadcast, promo, documentary, Caribbean), then voice it with Venice AI or ElevenLabs voices, record your own voice with a teleprompter, or have Termite write a brief for a voice actor on Fiverr or PeoplePerHour and import their recording. Background music is mixed underneath, and the result goes straight to the Video Maker. Termite doesn't copy or imitate real people's voices. |
| **PhoneGuard** | Opens a [PhoneGuard](https://github.com/BajanBob/PhoneGuard) spyware-scan report from your Android phone or iPhone, explains every finding in plain language, sets aside known false alarms (Samsung and other preinstalled apps, Android system services whose names also appear on iPhone spyware lists, work or school device management), and writes a documented PDF analysis with research notes and sources that opens straight in Termite's PDF viewer. It can also open the analysis in Word mode. |
| **Video & Movie Maker** | Clips, photos and title cards with trims, captions, fades and music, plus an AI storyboard. Exports MP4 or WebM in 16:9, 9:16 or square. |

**Ask Kiosk** sends a plain-English request to the right studio. The home screen learns which studios you use, and when, and suggests them. This is kept on your device.

### AI coalition
Kiosk can use several AI services. In **Fastest** mode it uses the first one in your list and falls back to the next if that fails. In **Council** mode it asks up to three at once and merges the best of their answers.

| Provider | Key |
|---|---|
| Claude | None needed inside Claude. Elsewhere, an Anthropic API key. |
| Venice AI | API key with credits. |
| OpenRouter free models (`openrouter/free`) | Free key. |
| Groq | Free key. |
| Google Gemini | Free key. |
| Ollama on your own computer | No key needed. |
| ElevenLabs (VoiceOver only) | API key. Voices added from its Voice Library to your account appear in Termite. |

Keys are stored only on your device. The desktop and Android apps send AI requests only to these services.

### Every day
A **hint of the day** pops up once a day. Click it to dismiss it.

### Matrix (in Kiosk)
Three AI assistants in one place: **Claude** (Anthropic), **DeepSeek** and **DaVinci**, Termite's own creative director, which runs on any AI you connect. Chat with one, or ask **all three** the same question, see the answers side by side, and blend the best into one. Tick "Include my open document" to ask about the PDF or Word file you have open. Answers can be copied, opened in Word or read aloud. Claude works with no key inside the Claude app; elsewhere add an Anthropic key. DeepSeek needs a DeepSeek API key (Kiosk › AI settings). **Free AI** is a fourth assistant that only uses free models (Gemini, Groq, OpenRouter, Ollama). If a paid service runs out of credit, free models take its seat automatically (DeepSeek's seat uses DeepSeek's free model on OpenRouter when one is offered), and **Free AI only** in Matrix or AI settings turns paid services off completely.

### Share
- **Smart Send:** type who should get it and how, in your own words: "WhatsApp it to Mum", "email it to sam@acme.com saying 'here's the draft'", "post in Bridgetown Business", "open my Facebook". Termite picks the app and the person, writes the message (or lets your AI write it from the document), attaches the file and opens the right chat or email. It learns who you send to and suggests them next time. People and suggestions stay on your device (Share › People).
  - **Android:** WhatsApp opens that person's chat with the file and message attached; email opens your mail app with address, subject, message and file filled in.
  - **Windows:** classic Outlook opens a draft with the file attached; other mail apps get a draft email file with it attached. Gmail, Outlook.com and Yahoo open with the email written, and the file is on the clipboard (Ctrl+V) and in Downloads › Termite. WhatsApp opens that person's chat with the message typed; press Ctrl+V to attach the file.
  - **Linux:** your mail app's compose window with the file attached (xdg-email).
- **WhatsApp:** on Android the file goes straight into WhatsApp (or WhatsApp Business), already attached. On Windows and Linux the WhatsApp button copies the file so you can paste it into the chat with Ctrl+V.
- **Facebook group:** pick a saved group, then save the file and open the group to attach it (PDF, Word, Excel, PowerPoint, text). Facebook stopped letting apps post into groups in April 2024, so this last tap is yours.
- **Facebook Page:** Pages can't attach documents, so Termite posts pictures of the pages. On Android, Facebook opens with the pictures ready; on desktop, they're saved in a .zip to upload.
- **Email and Bluetooth**, plus **Send…** on Android for any other app.

## Downloads

Get the zips from the [Releases page](../../releases):

| File | What it is |
|---|---|
| Termite-Windows-64bit-Installer.zip | 64-bit installer for Windows 10 and 11. It adds Termite to the Start menu and opens PDF and .docx files. |
| Termite-Windows-64bit-Portable.zip | A single 64-bit .exe that runs without installing. |
| Termite-Linux.zip | An AppImage (run `chmod +x` on it, then run it) and a .deb (`sudo apt install ./Termite-*.deb`). |
| Termite-Android.zip | Termite.apk for Android 7 and later. It installs over earlier versions. |

The Windows builds aren't code-signed, so SmartScreen may warn the first time. Choose **More info › Run anyway**.

## License

**Termite and Kiosk © 2026 Kammie Holder, Ai Innovation Studio.** Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

The Picture Editor is Termite's own tool. It is not affiliated with NCH Software, Microsoft, Adobe or any AI provider named here.

## Layout

- `web/`: the app itself, the same files as the Claude page. Kiosk is in `web/kiosk/`.
- `main.js`, `preload.js` and `package.json`: the Electron wrapper for Windows and Linux.
- `android/`: the Android WebView wrapper. It adds file picking, saving to Downloads, the share menu and AI network access.
- `.github/workflows/build.yml`: builds everything and attaches the zips to a release.
