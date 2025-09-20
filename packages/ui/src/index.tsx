import type {
  CSSProperties,
  PropsWithChildren,
  ReactNode,
  InputHTMLAttributes,
  ButtonHTMLAttributes,
} from "react";
import { clsx } from "clsx";

const panelStyle: CSSProperties = {
  background: "rgba(18, 18, 18, 0.92)",
  border: "1px solid #2d2d2d",
  borderRadius: 8,
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const panelHeaderStyle: CSSProperties = {
  padding: "8px 12px",
  borderBottom: "1px solid #2d2d2d",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  fontSize: 12,
  fontWeight: 600,
  color: "#e0e0e0",
  textTransform: "uppercase",
  letterSpacing: 0.6,
};

const toolbarStyle: CSSProperties = {
  height: 48,
  padding: "0 16px",
  borderBottom: "1px solid #1f1f1f",
  backgroundColor: "#080808",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  color: "#f1f1f1",
  fontSize: 13,
};

const buttonBaseStyle: CSSProperties = {
  padding: "6px 12px",
  borderRadius: 6,
  fontSize: 12,
  fontWeight: 600,
  border: "none",
  cursor: "pointer",
  transition: "background 0.2s ease",
};

const inputBaseStyle: CSSProperties = {
  backgroundColor: "#1f1f1f",
  border: "1px solid #2f2f2f",
  color: "#f4f4f4",
  borderRadius: 6,
  padding: "6px 8px",
  fontSize: 12,
  width: "100%",
};

export interface PanelProps extends PropsWithChildren {
  title?: string;
  className?: string;
  actions?: ReactNode;
  style?: CSSProperties;
}

export function Panel({ title, children, className, actions, style }: PanelProps) {
  return (
    <section className={clsx(className)} style={{ ...panelStyle, ...style }}>
      {title ? (
        <header style={panelHeaderStyle}>
          <span>{title}</span>
          {actions}
        </header>
      ) : null}
      <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
    </section>
  );
}

export interface ToolbarGroupProps extends PropsWithChildren {
  title?: string;
  style?: CSSProperties;
}

export function ToolbarGroup({ title, children, style }: ToolbarGroupProps) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, ...style }}>
      {title ? (
        <span style={{ fontSize: 10, letterSpacing: 1, color: "#888" }}>{title}</span>
      ) : null}
      {children}
    </div>
  );
}

export interface ToolbarProps extends PropsWithChildren {
  className?: string;
  style?: CSSProperties;
}

export function Toolbar({ children, className, style }: ToolbarProps) {
  return (
    <div className={clsx(className)} style={{ ...toolbarStyle, ...style }}>
      {children}
    </div>
  );
}

export function PropertyRow({
  label,
  children,
  style,
}: {
  label: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "6px 0",
        fontSize: 11,
        color: "#e6e6e6",
        ...style,
      }}
    >
      <span style={{ color: "#a0a0a0", marginRight: 8, letterSpacing: 0.8, textTransform: "uppercase" }}>
        {label}
      </span>
      <div style={{ flex: 1, textAlign: "right" }}>{children}</div>
    </div>
  );
}

export function Input(
  props: InputHTMLAttributes<HTMLInputElement> & { fullWidth?: boolean }
) {
  const { fullWidth, style, ...rest } = props;
  return (
    <input
      {...rest}
      style={{ ...inputBaseStyle, width: fullWidth ? "100%" : undefined, ...style }}
    />
  );
}

export function Button(
  props: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }
) {
  const { variant = "ghost", style, ...rest } = props;
  const variantStyle: CSSProperties =
    variant === "primary"
      ? { backgroundColor: "#32d399", color: "#050505" }
      : { backgroundColor: "#1c1c1c", color: "#f6f6f6" };
  return <button {...rest} style={{ ...buttonBaseStyle, ...variantStyle, ...style }} />;
}
