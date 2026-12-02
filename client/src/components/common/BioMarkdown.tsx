import React from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** GFM tables and autolinks; no raw HTML or remote image tracking in bios. */
export const BioMarkdown: React.FC<{ value: string }> = ({ value }) => (
  <div className="bio-markdown min-w-0 max-w-full break-words text-sm leading-relaxed txt-secondary">
    <Markdown skipHtml remarkPlugins={[remarkGfm]} disallowedElements={['img']}
      components={{
        a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all text-[#81B64C] underline underline-offset-2">{children}</a> : <span>{children}</span>,
        table: ({ children }) => <div className="my-2 max-w-full overflow-x-auto overscroll-contain" tabIndex={0} role="region" aria-label="Bio table"><table>{children}</table></div>,
      }}
    >{value}</Markdown>
  </div>
);
