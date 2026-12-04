import React, { useState } from 'react';
import { SiteSettings } from '../types';
import { IMAGES, formatWhatsAppUrl, sanitizePhoneHref } from '../store/catalog';
import { FoodImage } from './FoodImage';
import { SocialLinks } from './SocialLinks';

interface ContactPageProps {
  settings: SiteSettings;
  onToast: (msg: string) => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({ settings, onToast }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [submittedInquiry, setSubmittedInquiry] = useState<{
    name: string;
    phone: string;
    message: string;
  } | null>(null);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim() || !message.trim()) {
      const msg = 'Please enter your name and message.';
      setFormError(msg);
      onToast(msg);
      return;
    }
    const cleanPhone = phone.trim();
    if (cleanPhone && cleanPhone.replace(/[^\d]/g, '').length < 10) {
      const msg = 'Please enter a valid phone number (or leave it blank).';
      setFormError(msg);
      onToast(msg);
      return;
    }
    setSubmittedInquiry({
      name: name.trim(),
      phone: cleanPhone,
      message: message.trim(),
    });
    setName('');
    setPhone('');
    setMessage('');
    onToast('Inquiry ready! Choose WhatsApp or Email below to send it to our team.');
  };

  const inquiryText = submittedInquiry
    ? `Flavorist Inquiry from ${submittedInquiry.name}${
        submittedInquiry.phone ? ` (${submittedInquiry.phone})` : ''
      }:\n\n${submittedInquiry.message}`
    : '';
  const inquiryWaHref = submittedInquiry
    ? formatWhatsAppUrl(settings.whatsapp, inquiryText)
    : '';
  const inquiryMailHref = submittedInquiry
    ? `mailto:flavorist.pk@gmail.com?subject=${encodeURIComponent(
        `Flavorist Inquiry from ${submittedInquiry.name}`
      )}&body=${encodeURIComponent(inquiryText)}`
    : '';

  return (
    <div className="page-enter py-gutter-md lg:py-section-sm">
      <div className="max-w-5xl mx-auto px-page-margin lg:px-gutter-xl flex flex-col gap-gutter-lg lg:gap-gutter-xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg lg:gap-gutter-xl">
          <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md">
            <h1 className="font-headline text-headline-xl-mobile lg:text-headline-xl text-secondary uppercase">
              Contact Us
            </h1>
            <p className="font-body text-body-md text-outline">{settings.address}</p>
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-outline uppercase">Order Now</span>
              <a
                href={`tel:${sanitizePhoneHref(settings.phone1)}`}
                className="font-title text-title-lg text-secondary tabular-nums hover:text-primary transition-colors w-fit"
              >
                {settings.phone1}
              </a>
              {settings.phone2 && (
                <a
                  href={`tel:${sanitizePhoneHref(settings.phone2)}`}
                  className="font-title text-title-lg text-secondary tabular-nums hover:text-primary transition-colors w-fit"
                >
                  {settings.phone2}
                </a>
              )}
              <a
                href="mailto:flavorist.pk@gmail.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-body text-body-md text-secondary hover:text-primary transition-colors w-fit mt-1"
              >
                <svg className="w-5 h-5 fill-current text-primary shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z" />
                </svg>
                <span>flavorist.pk@gmail.com</span>
              </a>
            </div>

            <div className="rounded-lg bg-surface-container p-3 flex flex-col gap-0.5">
              <p className="font-label text-label-sm text-secondary">
                {settings.freeDelivery ? 'Free Home Delivery' : 'Home Delivery & Pickup'} ·{' '}
                {settings.openingHours}
              </p>
              <p className="font-body text-label-sm text-outline">
                Fast, Fresh &amp; Delicious...
              </p>
            </div>

            <SocialLinks variant="card" whatsapp={settings.whatsapp} onToast={onToast} />

            <a
              href={formatWhatsAppUrl(settings.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-proto inline-flex items-center justify-center gap-2 bg-success text-on-success font-label text-label-lg py-3 rounded-full"
            >
              Order on WhatsApp
            </a>
          </div>

          {submittedInquiry ? (
            <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-sm">
              <span className="font-script text-script-md text-secondary">Ready to Send</span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-secondary uppercase">
                Send Your Inquiry
              </h2>
              <div className="rounded-lg bg-surface-container p-3 text-body-md text-secondary flex flex-col gap-1">
                <p className="font-label text-label-sm">
                  {submittedInquiry.name}
                  {submittedInquiry.phone ? ` · ${submittedInquiry.phone}` : ''}
                </p>
                <p className="font-body text-body-md text-outline whitespace-pre-line">
                  {submittedInquiry.message}
                </p>
              </div>
              <p className="font-body text-label-sm text-outline">
                Tap below to open your message directly in WhatsApp or Email:
              </p>
              <a
                href={inquiryWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-proto inline-flex items-center justify-center bg-success text-on-success font-label text-label-lg py-3 rounded-full"
              >
                Send on WhatsApp →
              </a>
              <a
                href={inquiryMailHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-proto inline-flex items-center justify-center bg-primary text-on-primary font-label text-label-lg py-3 rounded-full hover:bg-flame-yellow"
              >
                Send via Email →
              </a>
              <button
                type="button"
                onClick={() => setSubmittedInquiry(null)}
                className="font-label text-label-sm text-secondary hover:text-primary underline cursor-pointer mt-auto pt-2"
              >
                Write Another Message
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSendMessage}
              className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md flex flex-col gap-gutter-sm"
            >
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-secondary uppercase">
                Send a Message
              </h2>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Your Name"
                required
                className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2 text-on-surface focus:outline-2 focus:outline-primary"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Phone Number (e.g. 0300-1234567)"
                className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2 text-on-surface focus:outline-2 focus:outline-primary"
              />
              <textarea
                rows={3}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Message or catering inquiry..."
                required
                className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2 text-on-surface focus:outline-2 focus:outline-primary"
              />
              {formError && (
                <p role="alert" className="font-label text-label-sm text-error">
                  {formError}
                </p>
              )}
              <button
                type="submit"
                className="btn-proto bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow mt-auto"
              >
                Send Message
              </button>
            </form>
          )}
        </div>

        {/* Visit Our Shop: Static Map Preview + Google Maps Link */}
        <div className="bg-surface text-on-surface rounded-xl p-gutter-md lg:p-gutter-xl shadow-md grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center">
          <a
            href="https://maps.app.goo.gl/fKh1mAsjrfSjhNSS7"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open Shop 09, AA Block Mkt, Canal Gardens, Lahore in Google Maps"
            className="md:col-span-5 rounded-xl overflow-hidden bg-surface-container block group"
          >
            <div className="h-56 overflow-hidden">
              <FoodImage
                src={IMAGES.shopFront}
                alt="Flavorist Fast Food Shop 09 Canal Gardens Lahore"
                width={480}
                height={320}
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </div>
          </a>
          <div className="md:col-span-7 flex flex-col items-start gap-gutter-sm">
            <span className="font-script text-script-md text-secondary">Visit Our Shop</span>
            <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-secondary uppercase">
              {settings.address}
            </h2>
            <p className="font-body text-body-md text-secondary">
              {settings.freeDelivery ? 'Free Home Delivery · ' : ''}
              {settings.openingHours} · Fast, Fresh &amp; Delicious...
            </p>
            <a
              href="https://maps.app.goo.gl/fKh1mAsjrfSjhNSS7"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-proto inline-flex items-center gap-2 bg-primary text-on-primary font-label text-label-lg px-gutter-xl py-3 rounded-full shadow-sm hover:bg-flame-yellow"
            >
              <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21.71 11.29l-9-9a.996.996 0 0 0-1.41 0l-9 9a.996.996 0 0 0 0 1.41l9 9c.39.39 1.02.39 1.41 0l9-9a.996.996 0 0 0 0-1.41zM14 14.5V12h-4v3H8v-4c0-.55.45-1 1-1h5V7.5l3.5 3.5-3.5 3.5z" />
              </svg>
              <span>Get Directions</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
