const express = require('express');
const { Resend } = require('resend'); 
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const app = express();
require('dotenv').config();

const resend = new Resend(process.env.RESEND_API_KEY);

app.set('trust proxy', 1);

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

app.use(express.json());
app.use(cors({
  origin: [
    "https://timeless-photobooth.vercel.app",
    "https://www.timelessphotoboothto.ca",
    "https://timelessphotoboothto.ca",
  ],
}));

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const SINGLE_LINE = /^[^\x00-\x1F\x7F]*$/;

const CONTACT_FIELDS = {
  firstName: { required: true, max: 100, singleLine: true },
  lastName: { required: true, max: 100, singleLine: true },
  email: { required: true, max: 254, singleLine: true },
  phone: { required: false, max: 30, singleLine: true },
  date: { required: false, max: 30, singleLine: true },
  message: { required: true, max: 2000, singleLine: false },
};

const validateContact = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Invalid request body';
  for (const [name, rule] of Object.entries(CONTACT_FIELDS)) {
    const value = body[name];
    if (value === undefined || value === null || value === '') {
      if (rule.required) return `${name} is required`;
      continue;
    }
    if (typeof value !== 'string') return `${name} must be a string`;
    if (rule.required && value.trim() === '') return `${name} is required`;
    if (value.length > rule.max) return `${name} must be at most ${rule.max} characters`;
    if (rule.singleLine && !SINGLE_LINE.test(value)) return `${name} contains invalid characters`;
  }
  if (!EMAIL_PATTERN.test(body.email)) return 'email is invalid';
  return null;
};

app.post('/api/contact', contactLimiter, async (req, res) => {
  // 1. Added phone and date to the destructuring list
  const validationError = validateContact(req.body);
  if (validationError) return res.status(400).json({ error: validationError });

  const { firstName, lastName, email, phone, date, message } = req.body;
  const safe = {
    firstName: escapeHtml(firstName),
    lastName: escapeHtml(lastName),
    email: escapeHtml(email),
    phone: phone ? escapeHtml(phone) : 'Not provided',
    date: date ? escapeHtml(date) : 'TBD',
    message: escapeHtml(message).replace(/\r?\n/g, '<br />'),
  };

  try {
    const { data, error } = await resend.emails.send({
      from: 'Timeless Booth <onboarding@resend.dev>', 
      to: 'timelessphotoboothto@gmail.com', 
      replyTo: email, 
      subject: `New Inquiry from ${firstName} ${lastName}`,
      // 2. Updated the HTML template to include the new data fields
      html: `
        <div style="font-family: sans-serif; color: #5D4037; line-height: 1.6;">
          <h2 style="border-bottom: 1px solid #D7C4B7; padding-bottom: 10px;">New Quote Request</h2>
          <p><strong>Customer:</strong> ${safe.firstName} ${safe.lastName}</p>
          <p><strong>Email:</strong> ${safe.email}</p>
          <p><strong>Phone Number:</strong> ${safe.phone}</p>
          <p><strong>Event Date:</strong> ${safe.date}</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
          <p><strong>Vision & Selected Services:</strong></p>
          <p style="background: #FAF9F6; padding: 15px; border-radius: 8px; border: 1px solid #E0DED7;">
            ${safe.message}
          </p>
        </div>
      `,
    });

    if (error) return res.status(403).json({ error: error.message });
    res.status(200).json({ message: 'Success' });
  } catch (err) {
    console.error("Server Error:", err);
    res.status(500).json({ error: 'Internal Error' });
  }
});

app.listen(process.env.PORT || 10000, '0.0.0.0', () => {
  console.log(`Server is live and listening on port ${process.env.PORT || 10000}`);
});