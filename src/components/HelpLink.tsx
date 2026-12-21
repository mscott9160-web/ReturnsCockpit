// The user guide, read on GitHub so there is only one copy to keep up to date.
export const userGuideUrl =
  "https://github.com/mscott9160-web/ReturnsCockpit/blob/master/docs/user-guide.md";

export function HelpLink() {
  return (
    <a
      className="help-link"
      href={userGuideUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Help (user guide, opens in new tab)"
    >
      Help
    </a>
  );
}
