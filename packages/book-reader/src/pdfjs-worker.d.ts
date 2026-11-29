// The legacy worker ships without its own declaration. Only imported to run pdf.js in the page's
// thread when the host cannot give a worker URL.
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
    export const WorkerMessageHandler: unknown;
}
