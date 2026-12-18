import { Body, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "react-email";

/**
 * The one-time login code email (React Email). Light paper, one white sheet, the code in large
 * monospace digits. Inline styles only: email clients ignore stylesheets.
 */
export function LoginCodeEmail({ code, minutes }: { code: string; minutes: number }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{`Your Potemkin login code is ${code}`}</Preview>
      <Body style={body}>
        <Container style={sheet}>
          <Section style={{ padding: "8px 0 28px" }}>
            <table role="presentation" cellPadding={0} cellSpacing={0}>
              <tbody>
                <tr>
                  <td style={markCell} aria-hidden="true">
                    <div style={mark}>&nbsp;</div>
                  </td>
                  <td style={wordmark}>Potemkin</td>
                </tr>
              </tbody>
            </table>
          </Section>
          <Heading as="h1" style={heading}>
            Your login code
          </Heading>
          <Text style={lead}>Enter this code on the Potemkin login page. It works once and expires in {minutes} minutes.</Text>
          <Section style={codeBox}>
            <Text style={codeText}>{code}</Text>
          </Section>
          <Hr style={hr} />
          <Text style={note}>
            Did not try to log in? Ignore this email. Nobody can use the code without access to your inbox.
          </Text>
        </Container>
        <Text style={footer}>Potemkin · deception for AI agents · potemkin.shiwa.io</Text>
      </Body>
    </Html>
  );
}


const font = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, Helvetica, Arial, sans-serif';

const body = { backgroundColor: "#f5f3f1", fontFamily: font, margin: 0, padding: "40px 12px" };
const sheet = {
  backgroundColor: "#ffffff",
  borderRadius: "24px",
  border: "1px solid rgba(28,25,23,0.08)",
  maxWidth: "480px",
  margin: "0 auto",
  padding: "36px 40px 32px",
};
const markCell = { paddingRight: "10px", verticalAlign: "middle" as const };
const mark = {
  width: "22px",
  height: "22px",
  borderRadius: "9999px",
  background: "radial-gradient(circle at 32% 30%, #fbe8ff 0%, #d7b4ff 30%, #9a7bff 58%, #5f6bff 82%, #3d4fd6 100%)",
  backgroundColor: "#9a7bff",
  outline: "1.5px dashed rgba(105,39,218,0.45)",
  outlineOffset: "3px",
};
const wordmark = { fontSize: "18px", fontWeight: 600, letterSpacing: "-0.03em", color: "#0c0a09", verticalAlign: "middle" as const };
const heading = { fontSize: "30px", lineHeight: "1.15", fontWeight: 400, letterSpacing: "-0.03em", color: "#0c0a09", margin: "0 0 10px" };
const lead = { fontSize: "15px", lineHeight: "24px", color: "#57534e", margin: "0 0 24px" };
const codeBox = { backgroundColor: "#f5f3f1", borderRadius: "16px", padding: "18px 0", textAlign: "center" as const };
const codeText = {
  fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  fontSize: "34px",
  lineHeight: "40px",
  letterSpacing: "0.32em",
  fontWeight: 600,
  color: "#0c0a09",
  margin: 0,
  paddingLeft: "0.32em",
};
const hr = { borderColor: "rgba(28,25,23,0.09)", margin: "28px 0 18px" };
const note = { fontSize: "13px", lineHeight: "20px", color: "#6f6a65", margin: 0 };
const footer = { fontSize: "12px", color: "#6f6a65", textAlign: "center" as const, margin: "20px 0 0" };
