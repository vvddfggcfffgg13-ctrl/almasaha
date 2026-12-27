export type EmailSubmissionStatus =
  | 'under_review'
  | 'needs_info'
  | 'approved'
  | 'rejected'
  | 'archived';

export type EmailApplicationTrack = 'writer' | 'editor' | 'volunteer';

export interface SubmissionEmailContent {
  subject: string;
  html: string;
  text: string;
}

const SITE_URL = 'https://almasaha.pages.dev/';
const OFFICIAL_EMAIL = 'fdm42143@gmail.com';
const SENDER_DISPLAY = 'مجلة المساحة | ALMASAHA';
const SIGNATURE = 'هيئة تحرير مجلة المساحة';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function trackLabelAr(track?: string | null): string {
  switch ((track ?? '').toLowerCase()) {
    case 'editor':
      return 'محرر';
    case 'volunteer':
      return 'متطوع';
    default:
      return 'كاتب';
  }
}

export function trackPhraseAr(track?: string | null): string {
  switch ((track ?? '').toLowerCase()) {
    case 'editor':
      return 'التحرير';
    case 'volunteer':
      return 'العمل التطوعي';
    default:
      return 'الكتابة والمساهمة الثقافية';
  }
}

function paragraph(htmlInner: string): string {
  return `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.9;color:#1C1C1E;text-align:right;">${htmlInner}</p>`;
}

function calloutBox(title: string, bodyHtml: string, accentHex: string, bgHex: string): string {
  return `
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;border-radius:14px;background-color:${bgHex};border-right:4px solid ${accentHex};">
    <tr>
      <td style="padding:16px 18px;text-align:right;">
        <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:${accentHex};">${title}</p>
        <div style="font-size:14px;line-height:1.85;color:#2C2C2E;">${bodyHtml}</div>
      </td>
    </tr>
  </table>`;
}

function renderEmailShell(params: {
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  heading: string;
  greetingName: string;
  bodyHtml: string;
}): string {
  const safeName = escapeHtml(params.greetingName);
  const safeHeading = escapeHtml(params.heading);
  const safeBadge = escapeHtml(params.badgeLabel);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${safeHeading}</title>
</head>
<body dir="rtl" style="margin:0;padding:0;background-color:#F2F2F7;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#000000;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F2F2F7;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #E5E5EA;box-shadow:0 4px 16px rgba(0,0,0,0.04);">
          <!-- Header -->
          <tr>
            <td style="padding:26px 28px 22px 28px;border-bottom:1px solid #ECECF0;background-color:#FFFFFF;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="right" style="vertical-align:middle;">
                    <a href="${SITE_URL}" target="_blank" style="text-decoration:none;color:#000000;">
                      <span style="display:inline-block;font-size:24px;font-weight:700;letter-spacing:-0.02em;color:#000000;">المساحة</span>
                    </a>
                    <div style="font-size:11px;color:#6E6E73;margin-top:2px;">مجلة ثقافية فكرية معاصرة</div>
                  </td>
                  <td align="left" style="vertical-align:middle;direction:ltr;">
                    <span style="display:inline-block;font-size:11px;font-weight:600;letter-spacing:0.12em;color:#007AFF;">ALMASAHA</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:28px 28px 18px 28px;direction:rtl;text-align:right;">
              <div style="margin:0 0 14px 0;">
                <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:${params.badgeBg};color:${params.badgeColor};font-size:12px;font-weight:600;">
                  ${safeBadge}
                </span>
              </div>

              <h1 style="margin:0 0 20px 0;font-size:22px;line-height:1.45;font-weight:700;color:#000000;text-align:right;">
                ${safeHeading}
              </h1>

              ${paragraph(`تحية طيبة، ${safeName}`)}
              ${params.bodyHtml}

              <!-- Signature -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;border-top:1px solid #ECECF0;">
                <tr>
                  <td style="padding-top:18px;text-align:right;">
                    <p style="margin:0 0 4px 0;font-size:14px;color:#3C3C43;">مع خالص التقدير والاحترام،</p>
                    <p style="margin:0;font-size:15px;font-weight:700;color:#000000;">${SIGNATURE}</p>
                    <p style="margin:4px 0 0 0;font-size:12px;color:#6E6E73;">${SENDER_DISPLAY}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 28px 22px 28px;background-color:#F7F7FA;border-top:1px solid #ECECF0;text-align:center;">
              <p style="margin:0 0 6px 0;font-size:12px;color:#6E6E73;line-height:1.7;">
                <a href="${SITE_URL}" target="_blank" style="color:#007AFF;text-decoration:none;font-weight:600;">${SITE_URL}</a>
                &nbsp;·&nbsp;
                <a href="mailto:${OFFICIAL_EMAIL}" style="color:#3C3C43;text-decoration:none;" dir="ltr">${OFFICIAL_EMAIL}</a>
              </p>
              <p style="margin:0;font-size:11px;color:#8E8E93;line-height:1.6;">
                تصلك هذه الرسالة بخصوص طلب الانضمام الذي قدّمته عبر مجلة المساحة.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildSubmissionEmail(input: {
  status: EmailSubmissionStatus;
  applicationType?: string | null;
  fullName: string;
  specialty?: string | null;
  applicantMessage?: string | null;
}): SubmissionEmailContent {
  const name = input.fullName.trim() || 'الأستاذ الكريم';
  const track = (input.applicationType ?? 'writer').toLowerCase() as EmailApplicationTrack;
  const trackLabel = trackLabelAr(track);
  const trackDomain = trackPhraseAr(track);
  const specialty = (input.specialty ?? '').trim();
  const note = (input.applicantMessage ?? '').trim();
  const safeNoteHtml = escapeHtml(note).replace(/\n/g, '<br />');
  const safeTrack = escapeHtml(trackLabel);
  const safeSpecialty = escapeHtml(specialty);

  if (input.status === 'approved') {
    const subject = `تهنئة بقبول طلب انضمامك ك${trackLabel} في مجلة المساحة`;

    const editorClauseHtml =
      track === 'editor'
        ? paragraph(
            'كما نودّ التوضيح بالنسبة لمسار <strong>المحرر</strong> أن منح صلاحيات التحرير داخل لوحة المجلة يتم بصورة مستقلة بقرار من المؤسس عند الحاجة وتنظيم المهام.'
          )
        : '';

    const editorClauseText =
      track === 'editor'
        ? '\nكما نودّ التوضيح بالنسبة لمسار المحرر أن منح صلاحيات التحرير داخل لوحة المجلة يتم بصورة مستقلة بقرار من المؤسس عند الحاجة وتنظيم المهام.\n'
        : '';

    const noteHtml = note
      ? calloutBox('ملاحظة من هيئة التحرير', safeNoteHtml, '#007AFF', '#F0F6FF')
      : '';
    const noteText = note ? `\nملاحظة من هيئة التحرير:\n${note}\n` : '';

    const specialtyClause = specialty
      ? ` ضمن مجال <strong>${safeSpecialty}</strong>`
      : '';
    const specialtyClauseText = specialty ? ` ضمن مجال ${specialty}` : '';

    const bodyHtml = [
      paragraph(
        `يسرّنا إبلاغك بقبول طلب انضمامك إلى <strong>مجلة المساحة</strong> في مسار <strong>${safeTrack}</strong>${specialtyClause}. نهنّئك بهذه الخطوة ونرحّب بك في مجتمع المجلة الثقافي.`
      ),
      calloutBox(
        'ملاحظات تنظيمية مهمة حول طبيعة المشاركة',
        `
        <ul style="margin:0;padding:0 18px 0 0;line-height:1.9;">
          <li>تأتي هذه المشاركة في المرحلة التأسيسية ضمن عمل <strong>تطوعي بالكامل</strong>، ولا تترتب عليها رواتب أو أجور أو عقود عمل حالياً.</li>
          <li>قبول الطلب <strong>لا يمنح صلاحيات إدارية أو تحريرية تلقائياً</strong> داخل منصة المجلة.</li>
          <li>نأمل الالتزام بالسياسة التحريرية وشروط النشر ومعايير الخصوصية والأمانة المهنية و<strong>حقوق الملكية الفكرية</strong> المعتمدة في المجلة.</li>
        </ul>`,
        '#15803D',
        '#F0FDF4'
      ),
      editorClauseHtml,
      noteHtml,
      paragraph(
        `ستتواصل معك هيئة التحرير بشأن الخطوات التالية عند الحاجة. وإذا رغبت في مشاركتنا أي استفسار أو تحديث، يمكنك مراسلتنا مباشرةً عبر البريد الرسمي: <a href="mailto:${OFFICIAL_EMAIL}" style="color:#007AFF;text-decoration:none;" dir="ltr">${OFFICIAL_EMAIL}</a>.`
      ),
      paragraph(
        `كما يمكنك الاطّلاع على سياسة النشر والمبادئ التحريرية عبر موقعنا: <a href="${SITE_URL}editorial-policy" style="color:#007AFF;text-decoration:none;">${SITE_URL}editorial-policy</a>.`
      ),
    ].join('\n');

    const text = `تحية طيبة، ${name}

يسرّنا إبلاغك بقبول طلب انضمامك إلى مجلة المساحة في مسار ${trackLabel}${specialtyClauseText}. نهنّئك بهذه الخطوة ونرحّب بك في مجتمع المجلة الثقافي.

ملاحظات تنظيمية مهمة:
- تأتي هذه المشاركة في المرحلة التأسيسية ضمن عمل تطوعي بالكامل، ولا تترتب عليها رواتب أو أجور أو عقود عمل حالياً.
- قبول الطلب لا يمنح صلاحيات إدارية أو تحريرية تلقائياً داخل منصة المجلة.
- نأمل الالتزام بالسياسة التحريرية وشروط النشر ومعايير الخصوصية والأمانة المهنية وحقوق الملكية الفكرية المعتمدة في المجلة.
${editorClauseText}${noteText}
ستتواصل معك هيئة التحرير بشأن الخطوات التالية عند الحاجة، ويمكنك مراسلتنا عبر: ${OFFICIAL_EMAIL}

سياسة النشر: ${SITE_URL}editorial-policy

مع خالص التقدير والاحترام،
${SIGNATURE}
${SENDER_DISPLAY}
${SITE_URL}`;

    return {
      subject,
      html: renderEmailShell({
        badgeLabel: `تم قبول الطلب · مسار ${trackLabel}`,
        badgeBg: '#DCFCE7',
        badgeColor: '#166534',
        heading: `أهلاً بك في مجلة المساحة ك${trackLabel}`,
        greetingName: name,
        bodyHtml,
      }),
      text,
    };
  }

  if (input.status === 'rejected') {
    const subject = `بخصوص طلب انضمامك إلى مجلة المساحة (${trackLabel})`;

    const reasonHtml = note
      ? calloutBox('ملاحظة تحريرية حول القرار', safeNoteHtml, '#6E6E73', '#F5F5F7')
      : '';
    const reasonText = note ? `\nملاحظة تحريرية حول القرار:\n${note}\n` : '';

    const bodyHtml = [
      paragraph(
        `نشكرك على اهتمامك بمجلة المساحة وعلى الوقت الذي خصصته لتقديم طلب الانضمام في مسار <strong>${safeTrack}</strong>.`
      ),
      paragraph(
        'نأسف لإبلاغك بأننا لم نتمكن من قبول الطلب في المرحلة الحالية. ونؤكد لك أن هذا القرار يرتبط بالاحتياجات التحريرية والتنظيمية الراهنة، ولا يمثّل بأي حال حكماً على قدراتك أو قيمة أعمالك وإنتاجك المعرفي.'
      ),
      reasonHtml,
      paragraph(
        `نقدّر مبادرتك ونتمنى لك كل التوفيق في مسيرتك الثقافية، ونرحّب دائماً بمتابعتك لإصدارات المجلة عبر <a href="${SITE_URL}" style="color:#007AFF;text-decoration:none;">${SITE_URL}</a>.`
      ),
    ].join('\n');

    const text = `تحية طيبة، ${name}

نشكرك على اهتمامك بمجلة المساحة وعلى الوقت الذي خصصته لتقديم طلب الانضمام في مسار ${trackLabel}.

نأسف لإبلاغك بأننا لم نتمكن من قبول الطلب في المرحلة الحالية. ونؤكد لك أن هذا القرار يرتبط بالاحتياجات التحريرية والتنظيمية الراهنة، ولا يمثّل بأي حال حكماً على قدراتك أو قيمة أعمالك وإنتاجك المعرفي.
${reasonText}
نقدّر مبادرتك ونتمنى لك كل التوفيق، ونرحّب دائماً بمتابعتك للمجلة عبر: ${SITE_URL}

مع خالص التقدير والاحترام،
${SIGNATURE}
${SENDER_DISPLAY}
${OFFICIAL_EMAIL}`;

    return {
      subject,
      html: renderEmailShell({
        badgeLabel: 'نتيجة المراجعة التحريرية',
        badgeBg: '#F4F4F5',
        badgeColor: '#3F3F46',
        heading: 'تحديث بخصوص طلب انضمامك',
        greetingName: name,
        bodyHtml,
      }),
      text,
    };
  }

  if (input.status === 'needs_info') {
    const subject = `استكمال بيانات طلب انضمامك إلى مجلة المساحة (${trackLabel})`;

    const requestedDetailsHtml = note
      ? calloutBox('المعلومات المطلوبة لاستكمال الطلب', safeNoteHtml, '#C2410C', '#FFF7ED')
      : calloutBox(
          'المطلوب لاستكمال الطلب',
          'يرجى موافاتنا بأي نماذج أو توضيحات إضافية تعزّز طلبك في مسار ' +
            safeTrack +
            ' (مثل نبذة مختصرة أو روابط أعمال أو خبرات ذات صلة).',
          '#C2410C',
          '#FFF7ED'
        );

    const requestedDetailsText = note
      ? `\nالمعلومات المطلوبة لاستكمال الطلب:\n${note}\n`
      : `\nيرجى موافاتنا بأي نماذج أو توضيحات إضافية تعزّز طلبك في مسار ${trackLabel}.\n`;

    const bodyHtml = [
      paragraph(
        `أثناء مراجعة طلب انضمامك إلى مجلة المساحة في مسار <strong>${safeTrack}</strong>، لاحظت هيئة التحرير أننا نحتاج إلى بعض المعلومات أو التوضيحات الإضافية قبل اتخاذ القرار النهائي.`
      ),
      requestedDetailsHtml,
      paragraph(
        `يمكنك استكمال الطلب عبر الرد مباشرةً على هذه الرسالة أو المراسلة إلى البريد الرسمي للمجلة: <a href="mailto:${OFFICIAL_EMAIL}" style="color:#007AFF;text-decoration:none;font-weight:600;" dir="ltr">${OFFICIAL_EMAIL}</a> مع ذكر اسمك الكامل ومسار التقديم (${safeTrack}).`
      ),
      paragraph('نشكر تعاونك واهتمامك بالمشاركة في مشروعنا الثقافي.'),
    ].join('\n');

    const text = `تحية طيبة، ${name}

أثناء مراجعة طلب انضمامك إلى مجلة المساحة في مسار ${trackLabel}، نحتاج إلى بعض المعلومات أو التوضيحات الإضافية قبل اتخاذ القرار النهائي.
${requestedDetailsText}
يمكنك استكمال الطلب عبر الرد على هذه الرسالة أو مراسلتنا على: ${OFFICIAL_EMAIL} مع ذكر اسمك الكامل ومسار التقديم (${trackLabel}).

مع خالص التقدير والاحترام،
${SIGNATURE}
${SENDER_DISPLAY}
${SITE_URL}`;

    return {
      subject,
      html: renderEmailShell({
        badgeLabel: 'معلومات إضافية مطلوبة',
        badgeBg: '#FFEDD5',
        badgeColor: '#9A3412',
        heading: 'نحتاج توضيحات إضافية حول طلبك',
        greetingName: name,
        bodyHtml,
      }),
      text,
    };
  }

  if (input.status === 'archived') {
    const subject = `تحديث حول حالة طلبك في مجلة المساحة (${trackLabel})`;

    const bodyHtml = [
      paragraph(
        `نودّ إبلاغك بأنه تم حفظ طلب انضمامك في مسار <strong>${safeTrack}</strong> ضمن أرشيف مجلة المساحة في المرحلة الحالية.`
      ),
      note ? calloutBox('ملاحظة من هيئة التحرير', safeNoteHtml, '#6E6E73', '#F5F5F7') : '',
      paragraph(
        `نشكرك على اهتمامك وتواصلك معنا، ويمكنك مراسلتنا عبر <a href="mailto:${OFFICIAL_EMAIL}" style="color:#007AFF;text-decoration:none;" dir="ltr">${OFFICIAL_EMAIL}</a> عند وجود أي استفسار.`
      ),
    ].join('\n');

    const text = `تحية طيبة، ${name}

نودّ إبلاغك بأنه تم حفظ طلب انضمامك في مسار ${trackLabel} ضمن أرشيف مجلة المساحة في المرحلة الحالية.
${note ? `\nملاحظة من هيئة التحرير:\n${note}\n` : ''}
للاستفسار: ${OFFICIAL_EMAIL}

مع خالص التقدير والاحترام،
${SIGNATURE}
${SENDER_DISPLAY}
${SITE_URL}`;

    return {
      subject,
      html: renderEmailShell({
        badgeLabel: 'أرشفة الطلب',
        badgeBg: '#F4F4F5',
        badgeColor: '#52525B',
        heading: 'تم حفظ طلبك في الأرشيف',
        greetingName: name,
        bodyHtml,
      }),
      text,
    };
  }

  // Default: under_review
  const subject = `استلام طلب انضمامك وإحالته للمراجعة | مجلة المساحة (${trackLabel})`;
  const bodyHtml = [
    paragraph(
      `نؤكد لك استلام طلب انضمامك إلى <strong>مجلة المساحة</strong> في مسار <strong>${safeTrack}</strong>${
        specialty ? ` (${safeSpecialty})` : ''
      }، وقد أُحيل بالفعل إلى هيئة التحرير لمراجعته ضمن مجال ${escapeHtml(trackDomain)}.`
    ),
    paragraph(
      'الطلب لا يزال قيد الدراسة والتقييم التحريري في الوقت الحالي، وسنحرص على إبلاغك بالقرار النهائي عبر البريد الإلكتروني فور استكمال المراجعة.'
    ),
    note ? calloutBox('ملاحظة من فريق التحرير', safeNoteHtml, '#007AFF', '#F0F6FF') : '',
    paragraph(
      `نقدّر اهتمامك بالمشاركة في المساحة، ولأي استفسار عاجل يمكنك التواصل معنا عبر: <a href="mailto:${OFFICIAL_EMAIL}" style="color:#007AFF;text-decoration:none;" dir="ltr">${OFFICIAL_EMAIL}</a>.`
    ),
  ].join('\n');

  const text = `تحية طيبة، ${name}

نؤكد لك استلام طلب انضمامك إلى مجلة المساحة في مسار ${trackLabel}${
    specialty ? ` (${specialty})` : ''
  }، وقد أُحيل إلى هيئة التحرير لمراجعته.

الطلب لا يزال قيد الدراسة والتقييم التحريري في الوقت الحالي، وسنوافيك بالقرار النهائي عبر البريد الإلكتروني فور استكمال المراجعة.
${note ? `\nملاحظة من فريق التحرير:\n${note}\n` : ''}
للاستفسار: ${OFFICIAL_EMAIL}

مع خالص التقدير والاحترام،
${SIGNATURE}
${SENDER_DISPLAY}
${SITE_URL}`;

  return {
    subject,
    html: renderEmailShell({
      badgeLabel: 'قيد المراجعة التحريرية',
      badgeBg: '#DBEAFE',
      badgeColor: '#1D4ED8',
      heading: 'طلبك قيد المراجعة لدى هيئة التحرير',
      greetingName: name,
      bodyHtml,
    }),
    text,
  };
}
