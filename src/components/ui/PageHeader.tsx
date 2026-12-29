import { PageEyebrow } from "./PageEyebrow";

/**
 * The header every application page uses: the section as a small eyebrow, a serif title, one line
 * of description, optional metadata and actions.
 */
export function PageHeader({ title, description, meta, actions }: {
  title: React.ReactNode; description?: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-1">
      <div className="min-w-0 max-w-[820px]">
        <PageEyebrow />
        <h1 className="page-title mt-1 text-fg">{title}</h1>
        {description && <p className="page-desc mt-1.5 max-w-[720px]">{description}</p>}
        {meta && <div className="f-label mt-2 text-fg-3">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
