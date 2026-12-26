// An error boundary can render outside the providers, so
// ClientTranslationsProvider may not sit above it. The error screens therefore
// hold their own copy instead of calling `t()`, which would fail without that
// provider.
export const errorCopy = {
  en: {
    heading: "Something went wrong",
    description: "An unexpected error occurred. Please try again.",
    retry: "Try again",
  },
  zh: {
    heading: "出了点问题",
    description: "发生了意外错误，请重试。",
    retry: "重试",
  },
};
