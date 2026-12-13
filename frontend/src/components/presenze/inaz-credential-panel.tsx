import type { ComponentType, ReactNode, SVGProps } from "react";
import styles from "./inaz-credentials.module.css";

type PanelProps = {
  titleId: string;
  title: string;
  description: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: ReactNode;
};

export function InazCredentialPanel({ titleId, title, description, icon: Icon, children }: PanelProps) {
  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <header className={styles.heading}>
        <Icon />
        <div>
          <h3 id={titleId}>{title}</h3>
          <p>{description}</p>
        </div>
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

export function CredentialNotice({ failed, children }: { failed: boolean; children: ReactNode }) {
  return <div role={failed ? "alert" : "status"} className={failed ? styles.error : styles.notice}>{children}</div>;
}
