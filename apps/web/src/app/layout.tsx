import "./global.css";

/**
 * This file only loads `global.css`. StyleX currently requires at least one
 * imported CSS file. The CSS also sits above the `[locale]` layout, so a locale
 * change does not download it again.
 */
export default function Layout({ children }: React.PropsWithChildren<object>) {
  return children;
}
