/** Short privacy notice shown above the public form's submit button. */
export function PrivacyNotice() {
  return (
    <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
      Your answers are shared with the form owner. To prevent abuse we store a one-way hash of your IP address
      and your browser type. Written answers may be analysed by an AI service (OpenAI) to detect sentiment.
      Please don&apos;t include personal or sensitive information.
    </p>
  )
}
