// `.md?html` imports: a Markdown file converted to HTML at build time (markdownHtmlImport in vite.config.ts).
declare module '*.md?html' {
  const html: string
  export default html
}
