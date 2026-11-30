import React from 'react';
import Markdown from 'react-markdown';

/** Markdown is rendered as React elements, never raw HTML; images are disabled. */
export const BioMarkdown: React.FC<{ value: string }> = ({ value }) => <div className="bio-markdown break-words text-sm leading-relaxed txt-secondary"><Markdown skipHtml disallowedElements={['img']} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-[#81B64C] underline">{children}</a> }}>{value}</Markdown></div>;
