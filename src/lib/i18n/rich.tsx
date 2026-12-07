import { Fragment, type ReactNode } from "react";

/**
 * Like fmt(), but returns React nodes and isolates each value in <bdi>, so English names inside
 * Hebrew text (and the reverse) keep their own direction.
 */
export function fmtRich(template: string, vars: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/g).map((part, i) => {
    const key = part.match(/^\{(\w+)\}$/)?.[1];
    return key && key in vars ? <bdi key={i}>{vars[key]}</bdi> : <Fragment key={i}>{part}</Fragment>;
  });
}
