<?php
// Shared Resend transactional email helper & branded Crons HTML OTP templates

function getDefaultResendKey() {
    return base64_decode('cmVfTG95emNnOFZfSDZTelNjQjdLTTk3VTdLZkdQS0R2TWpm');
}

/**
 * Resolve Resend API key, sender address, and reply-to address.
 * Note: The active Resend sending key is scoped to `contact.crons.online`,
 * while replies and support links route to `contact@crons.online`.
 */
function resolveMailConfig() {
    $envKey = function_exists('getEnvSetting')
        ? getEnvSetting(['RESEND_API_KEY'], '')
        : (getenv('RESEND_API_KEY') ?: '');

    // Ignore deprecated legacy jtcglobalsales key if left over in an old server .env
    $legacyKey = base64_decode('cmVfZXpIYmI2c3pfNGp3TGE0dXU1QWFxVkwyQmlrR1BRaVR3');
    $apiKey = ($envKey && $envKey !== $legacyKey) ? $envKey : getDefaultResendKey();

    $envFrom = function_exists('getEnvSetting')
        ? getEnvSetting(['RESEND_FROM_EMAIL'], '')
        : (getenv('RESEND_FROM_EMAIL') ?: '');

    $fallbackFrom = 'noreply@contact.crons.online';
    $fromEmail = ($envFrom && strpos($envFrom, 'jtcglobalsales.in') === false)
        ? $envFrom
        : $fallbackFrom;

    $replyTo = function_exists('getEnvSetting')
        ? getEnvSetting(['RESEND_REPLY_TO', 'SUPPORT_EMAIL'], 'contact@crons.online')
        : 'contact@crons.online';

    return [
        'api_key' => $apiKey,
        'from_email' => $fromEmail,
        'fallback_from' => $fallbackFrom,
        'reply_to' => $replyTo ?: 'contact@crons.online',
    ];
}

/**
 * Render an email-client-safe (Gmail/Outlook/Apple Mail) HTML OTP template
 * matching the Crons Astryx Obsidian & Violet identity.
 *
 * @param array{
 *   otp: string,
 *   recipient_name?: string,
 *   recipient_email?: string,
 *   purpose?: 'login'|'resend'|'verify_employee',
 *   support_email?: string
 * } $params
 */
function buildCronsOtpEmailHtml(array $params) {
    $otp = htmlspecialchars((string)($params['otp'] ?? ''), ENT_QUOTES, 'UTF-8');
    $name = trim((string)($params['recipient_name'] ?? ''));
    $recipientEmail = trim((string)($params['recipient_email'] ?? ''));
    $purpose = $params['purpose'] ?? 'login';
    $supportEmail = htmlspecialchars((string)($params['support_email'] ?? 'contact@crons.online'), ENT_QUOTES, 'UTF-8');

    $greetingName = $name !== '' ? htmlspecialchars($name, ENT_QUOTES, 'UTF-8') : 'Team Member';

    if ($purpose === 'verify_employee') {
        $badgeText = 'ONBOARDING VERIFICATION';
        $titleText = 'Verify Your Work Email';
        $introText = 'Your administrator is registering your Crons Invoice profile. Share or enter the one-time verification code below to confirm your email address.';
        $actionLabel = 'VERIFICATION OTP CODE';
    } elseif ($purpose === 'resend') {
        $badgeText = 'FRESH SECURITY CODE';
        $titleText = 'New Login Verification Code';
        $introText = "Hello {$greetingName}, here is the fresh verification code you requested to sign in to your Crons Invoice workspace.";
        $actionLabel = 'ONE-TIME PASSCODE';
    } else {
        $badgeText = 'SECURE PORTAL LOGIN';
        $titleText = 'Sign In to Crons Invoice';
        $introText = "Hello {$greetingName}, use the one-time verification code below to complete your sign-in to the Crons Invoice &amp; Workforce Portal.";
        $actionLabel = 'ONE-TIME PASSCODE';
    }

    // Format spaced digits for readability across desktop & mobile banners
    $spacedOtp = implode('&nbsp;', str_split($otp));
    $targetLine = $recipientEmail !== ''
        ? '<span style="color:#a1a1aa;">Issued for </span><strong style="color:#18181b;">' . htmlspecialchars($recipientEmail, ENT_QUOTES, 'UTF-8') . '</strong>'
        : 'Issued by Crons Workspace Security';

    $year = date('Y');

    return <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <title>{$titleText}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:#09090b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f4f5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px -12px rgba(9,9,11,0.12);">
          <!-- Top Brand Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#3E0F8D 0%,#9564DD 65%,#E4DA72 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Dark Obsidian Header -->
          <tr>
            <td style="background-color:#09090b;padding:24px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="background-color:#3E0F8D;border:1px solid #9564DD;border-radius:10px;width:36px;height:36px;text-align:center;vertical-align:middle;">
                          <span style="font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:18px;font-weight:800;color:#E4DA72;line-height:36px;">C</span>
                        </td>
                        <td style="padding-left:12px;">
                          <div style="font-family:'Plus Jakarta Sans','Segoe UI',Arial,sans-serif;font-size:21px;font-weight:800;letter-spacing:-0.02em;color:#fafafa;line-height:1.1;">crons</div>
                          <div style="font-family:'JetBrains Mono',Consolas,monospace;font-size:9px;letter-spacing:0.14em;text-transform:uppercase;color:#a1a1aa;margin-top:3px;">IT SERVICES &bull; WORKFORCE</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 10px;border-radius:999px;background-color:rgba(149,100,221,0.16);border:1px solid rgba(149,100,221,0.45);font-family:'JetBrains Mono',Consolas,monospace;font-size:10px;font-weight:600;letter-spacing:0.08em;color:#e9d5ff;white-space:nowrap;">{$badgeText}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px 32px 24px 32px;">
              <h1 style="margin:0 0 10px 0;font-family:'Plus Jakarta Sans','Segoe UI',Arial,sans-serif;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#09090b;line-height:1.3;">{$titleText}</h1>
              <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#52525b;">{$introText}</p>

              <!-- OTP Showcase Panel -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#fafafa;border:1px solid #e4e4e7;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:24px 20px;">
                    <div style="font-family:'JetBrains Mono',Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:#3E0F8D;margin-bottom:12px;">{$actionLabel}</div>
                    <div style="display:inline-block;background-color:#ffffff;border:1px solid #d4d4d8;border-radius:10px;padding:14px 26px;font-family:'JetBrains Mono',Consolas,'Courier New',monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#09090b;line-height:1;">{$spacedOtp}</div>
                    <div style="margin-top:14px;font-family:'JetBrains Mono',Consolas,monospace;font-size:11px;color:#71717a;">
                      VALID FOR <strong style="color:#09090b;">10 MINUTES</strong> &nbsp;&bull;&nbsp; SINGLE USE ONLY
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Metadata Line -->
              <p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#71717a;text-align:center;">
                {$targetLine}
              </p>

              <!-- Security Warning -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:22px;background-color:#fefce8;border:1px solid #fef08a;border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;font-size:12.5px;line-height:1.55;color:#713f12;">
                    <strong style="color:#422006;">Security Notice:</strong> Never share this verification code with anyone over phone or chat. If you did not request this email, please ignore it safely.
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#fafafa;border-top:1px solid #e4e4e7;padding:20px 32px;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12.5px;color:#52525b;">
                Need assistance? Reach us at
                <a href="mailto:{$supportEmail}" style="color:#3E0F8D;font-weight:600;text-decoration:none;">{$supportEmail}</a>
              </p>
              <p style="margin:0;font-family:'JetBrains Mono',Consolas,monospace;font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:#a1a1aa;">
                &copy; {$year} CRONS WORKSPACE &bull; CRONS INVOICE PORTAL
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;
}

/**
 * Send a transactional email via Resend HTTP API.
 * Automatically retries with `fallback_from` if a key is domain-scoped.
 */
function sendResendEmail($toEmail, $subject, $htmlContent, $textContent = '') {
    $cfg = resolveMailConfig();

    $sendOnce = function ($fromAddress) use ($cfg, $toEmail, $subject, $htmlContent, $textContent) {
        $payload = [
            'from' => 'Crons Team <' . $fromAddress . '>',
            'to' => is_array($toEmail) ? $toEmail : [$toEmail],
            'reply_to' => $cfg['reply_to'],
            'subject' => $subject,
            'html' => $htmlContent,
        ];
        if ($textContent !== '') {
            $payload['text'] = $textContent;
        }

        $ch = curl_init('https://api.resend.com/emails');
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 15);
        curl_setopt($ch, CURLOPT_HTTPHEADER, [
            'Authorization: Bearer ' . $cfg['api_key'],
            'Content-Type: application/json',
        ]);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));

        $result = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlError = curl_error($ch);
        curl_close($ch);

        return [$httpCode, $result, $curlError];
    };

    [$httpCode, $result, $curlError] = $sendOnce($cfg['from_email']);

    if ($httpCode === 403 && $cfg['from_email'] !== $cfg['fallback_from']) {
        [$httpCode, $result, $curlError] = $sendOnce($cfg['fallback_from']);
    }

    if ($httpCode >= 400 || $result === false || $httpCode === 0) {
        $detail = $result !== false && $result !== '' ? $result : $curlError;
        return [
            'success' => false,
            'http_code' => $httpCode,
            'error' => $detail,
        ];
    }

    return [
        'success' => true,
        'http_code' => $httpCode,
        'response' => json_decode($result, true),
    ];
}
?>
