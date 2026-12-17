import React from 'react';
import { LineTemplate, TEMPLATE_LABEL, TEMPLATE_STYLE } from '../../utils/lineTemplate.js';

/** "Corporate" / "IR" pill. */
export const TemplateBadge: React.FC<{ template: LineTemplate; className?: string }> = ({ template, className = '' }) => (
  <span
    className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${TEMPLATE_STYLE[template]} ${className}`}
  >
    {TEMPLATE_LABEL[template]}
  </span>
);

/** All templates used by a list (usually one; a mixed list shows both). */
export const TemplateBadges: React.FC<{ templates: LineTemplate[] }> = ({ templates }) =>
  templates.length === 0 ? (
    <span className="text-slate-400">—</span>
  ) : (
    <span className="inline-flex flex-wrap gap-1">
      {templates.map((t) => (
        <TemplateBadge key={t} template={t} />
      ))}
    </span>
  );
