# Third party notices

The application bundles these browser libraries locally:

| Library | Version | License | Source |
| --- | --- | --- | --- |
| SheetJS Community Edition | 0.20.3 | Apache-2.0 | [Official standalone distribution](https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js) · [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| jsPDF | 4.2.1 | MIT | [Official package](https://www.npmjs.com/package/jspdf) · [MIT License](https://github.com/parallax/jsPDF/blob/master/LICENSE) |
| jsPDF-AutoTable | 5.0.9 | MIT | [Official package](https://www.npmjs.com/package/jspdf-autotable) · [MIT License](https://github.com/simonbengtsson/jsPDF-AutoTable/blob/main/LICENSE) |
| PDF.js (`pdfjs-dist`) | 6.5.438 | Apache-2.0 | [npm package](https://www.npmjs.com/package/pdfjs-dist) · bundled license: `pdfjs/package/LICENSE` |
| Motion | 15.0.3 | MIT | [npm package](https://www.npmjs.com/package/motion) · bundled license: `assets/vendor/motion-license.txt` |
| Public Sans | Variable webfont | SIL Open Font License 1.1 | [Google Fonts source](https://github.com/google/fonts/tree/main/ofl/publicsans) · bundled license: `assets/fonts/OFL-Public-Sans.txt` |
| Space Grotesk | Variable webfont | SIL Open Font License 1.1 | [Google Fonts source](https://github.com/google/fonts/tree/main/ofl/spacegrotesk) · bundled license: `assets/fonts/OFL-Space-Grotesk.txt` |

The generated Excel files are written in the browser. PDF reading and generation also run locally; these libraries do not send the entered data to their package maintainers. Both typefaces are served from the local `assets/fonts/` folder, so rendering them does not require an external font request.
