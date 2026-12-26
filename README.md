# Quire for the browser

**Open it: https://vipinkmz1997.github.io/quire-pdf-editor/**

A PDF editor that runs entirely in the visitor's browser. There is no server part: a PDF opened here is read, changed and saved on the visitor's own computer and is never uploaded.

It has the same tools as the Quire app for Windows: edit text and pictures, comment, sign, organise pages, fill in and make forms, redact, set passwords, recognise text in scans, and convert to Word, Excel, PowerPoint, pictures and text.

## Put a copy on GitHub Pages

1. On GitHub, make a new **public** repository. Do not add a README.
2. Upload all the files here, so that `index.html` is at the top of the repository.
   - In the browser: open the repository, choose *uploading an existing file*, select everything in the folder and drag it in. GitHub accepts up to 100 files at a time and 25 MB for each file, and this folder is within both.
   - The empty file `.nojekyll` must go too. Some systems hide names that start with a dot. If it did not upload, choose *Add file, Create new file*, name it `.nojekyll` and save it empty.
3. In the repository open **Settings, Pages**. Under *Build and deployment* choose *Deploy from a branch*, then the branch `main` and the folder `/ (root)`, and press Save.
4. After a minute or two the site is at `https://YOUR-NAME.github.io/YOUR-REPOSITORY/`.

Any other static host works the same way. The addresses inside are relative, so the site can be in a folder.

### With Git instead

```
git init -b main
git add .
git commit -m "Quire for the browser"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPOSITORY.git
git push -u origin main
```

## Try it on this computer

Opening `index.html` by double-click does not work, because browsers do not let such pages load an engine. Start a small server in this folder and open `http://localhost:8000`:

```
py -m http.server 8000
```

## Good to know

- **First visit.** About 25 MB is downloaded once and then kept, so later visits start in a few seconds and work without a connection. Text recognition and the Office converters are fetched the first time they are used.
- **Saving.** In Edge and Chrome on a computer, Save writes to the same file. Firefox, Safari and phones put a new copy in Downloads, because they do not let a page change files.
- **Unsaved work** is copied into the browser's own storage every 20 seconds and offered again after a crash. PDFs with a password are not copied.
- **Memory.** An open page uses about 650 MB of memory, and about 1.4 GB while it converts to Word or signs. Close other programs if the computer is short of it.
- **Size.** The file has to fit in the browser's memory. Some hundred MB is fine on a computer, less on a phone.
- **Fonts.** The page cannot see the fonts installed on the computer. It brings free fonts with the same letter widths as Arial, Times New Roman, Courier New, Calibri and Cambria. *Menu, Add a font from your computer* adds your own.
- **Signatures.** Signing with a certificate and seeing whether a signed PDF was changed both work. Confirming who the signer is needs the app for Windows or another PDF reader.

## Change it

The page is plain HTML, CSS and JavaScript in `index.html`, `css` and `js`; there is nothing to compile. `vendor` holds the engine and fonts, unchanged from their makers. `py/quire.zip` holds the Python part, and is made from the `quire` folder of the full project by `tools/build_web.py`.

If you publish a copy elsewhere, set `SOURCE` in `js/app.js` to the address of your repository. The About window links to it.

## Licence

Quire for the browser contains MuPDF and PyMuPDF, which are free software under the GNU Affero General Public License 3. Anyone who puts this site online must let its users have the complete source code. A public repository with these files does that. See `LICENCE.txt`.
