import {useId, type ReactNode} from "react";
import {ArrowLeft, X, type LucideIcon} from "lucide-react";
import "./menu.css";

interface Props {
  title: string;
  icon: LucideIcon;
  close: () => void;
  closeLabel?: string;
  back?: () => void;
  bodyClass?: string;
  children: ReactNode;
}

export function MenuScreen({title, icon: Icon, close, closeLabel = "Close menu", back, bodyClass = "", children}: Props) {
  const heading = useId();
  return <section role="dialog" aria-labelledby={heading} className="screen-menu">
    <header className="menu-head">
      {back
        ? <button type="button" className="menu-back" onClick={back} autoFocus aria-label="Back to menu" title="Back to menu">
          <ArrowLeft aria-hidden="true"/>
        </button>
        : <Icon className="menu-emblem" aria-hidden="true"/>}
      <h1 id={heading}>{title}</h1>
      <button type="button" className="menu-close" aria-label={closeLabel} title={closeLabel + " (Esc)"}
        autoFocus={!back} onClick={close}><kbd aria-hidden="true">Esc</kbd><X aria-hidden="true"/></button>
    </header>
    <div key={title} className={"menu-body " + bodyClass}>{children}</div>
  </section>;
}
