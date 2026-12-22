// Page starters: the designs behind "New page". Each is a list of section archetypes with copy that
// tells the author what to write, so a new page opens as a real layout instead of an empty canvas.
// Labels, descriptions and thumbnails live in app/services/page_starters.rb under the same keys.

const nav = (cta) => ({ name: 'nav', content: { nav: { links: [{ text: 'Benefits', url: '#benefits' }, { text: 'Questions', url: '#questions' }], cta } } });
const siteNav = { name: 'nav', content: { nav: { links: [{ text: 'Home', url: '/' }], cta: { label: 'Get in touch', url: '#contact' } } } };
const benefits = (title, lede, features, variant = 'cards') => ({ name: 'features', variant, id: 'benefits', content: { eyebrow: 'Benefits', featureTitle: title, featureLede: lede, features } });
const questions = (faq) => ({ name: 'faq', id: 'questions', content: { faqTitle: 'Questions people ask', faq } });
const SECOND_ACTION = { label: 'See the benefits', url: '#benefits' };

const THREE_BENEFITS = [
    { title: 'The first benefit', body: 'Name the result people get, then say in one sentence how it happens.' },
    { title: 'The second benefit', body: 'Pick something different from the first. Concrete details beat big words.' },
    { title: 'The third benefit', body: 'Answer the doubt that stops most people from saying yes.' },
];

export const PAGE_STARTERS = {
    landing: [
        nav({ label: 'Get started', url: '#start' }),
        { name: 'hero', variant: 'split', content: { eyebrow: 'Who this is for', title: 'Say what people get, in one line', lede: 'Add a sentence or two on how it works and why it matters to them.', cta: { label: 'Get started', url: '#start' }, secondary: SECOND_ACTION } },
        benefits('Three reasons to choose you', 'Lead with the one that matters most to your customer.', THREE_BENEFITS),
        { name: 'testimonials', content: { testimonialTitle: 'What customers say' } },
        questions([
            { question: 'What happens after I sign up?', answer: 'Walk them through the first step, so there are no surprises.' },
            { question: 'How much does it cost?', answer: 'Be direct. If it depends, say what it depends on.' },
            { question: 'Who can I talk to?', answer: 'Give a name, an email address or a phone number.' },
        ]),
        { name: 'cta', id: 'start', content: { ctaTitle: 'Ready when you are', ctaLede: 'Repeat the promise from the top of the page, then ask once.', cta: { label: 'Get started', url: '#start' }, secondary: SECOND_ACTION } },
    ],
    lead: [
        { name: 'hero', variant: 'centered', form: true, id: 'start', content: { eyebrow: 'Free guide', title: 'Name the thing they will get', lede: 'Say what is inside and how quickly it helps. The form below sends every sign-up to Convert.', secondary: SECOND_ACTION } },
        benefits('What is inside', 'Three things they will know or have by the end.', THREE_BENEFITS),
    ],
    sales: [
        nav({ label: 'See pricing', url: '#pricing' }),
        { name: 'hero', variant: 'centered', content: { eyebrow: 'Your product', title: 'The problem you solve, in their words', lede: 'Describe life after buying. Keep it specific and believable.', cta: { label: 'See pricing', url: '#pricing' }, secondary: SECOND_ACTION } },
        benefits('Why it is worth it', 'Connect each feature to what it changes for the buyer.', THREE_BENEFITS, 'bento'),
        { name: 'pricing', id: 'pricing', content: { plans: [
            { name: 'Basic', monthly: '$0', yearly: '$0', note: 'Who this plan suits.', features: ['What is included', 'Another item'], cta: { label: 'Choose Basic', url: '#' } },
            { name: 'Standard', monthly: '$0', yearly: '$0', note: 'The one most people should pick.', features: ['Everything in Basic', 'The main upgrade', 'Another item'], cta: { label: 'Choose Standard', url: '#' }, featured: true },
            { name: 'Premium', monthly: '$0', yearly: '$0', note: 'For people who need more.', features: ['Everything in Standard', 'The extra help'], cta: { label: 'Choose Premium', url: '#' } },
        ] } },
        questions([
            { question: 'Can I get a refund?', answer: 'State your policy in plain words.' },
            { question: 'How soon does it start?', answer: 'Say what happens in the first day or week.' },
            { question: 'Is it right for me?', answer: 'Say who it suits, and who it does not.' },
        ]),
    ],
    event: [
        { name: 'hero', variant: 'centered', form: true, id: 'join', content: { eyebrow: 'Day, date and time', title: 'Name your event', lede: 'Say what people will learn or do, how long it takes, and where it happens.', cta: { label: 'Save my place', url: '#join' }, secondary: SECOND_ACTION } },
        benefits('What we will cover', 'Three takeaways, so people know it is worth their time.', THREE_BENEFITS),
        questions([
            { question: 'Will there be a recording?', answer: 'Tell people whether they can watch it later.' },
            { question: 'How do I join?', answer: 'Explain when the link or the directions arrive.' },
        ]),
    ],
    thanks: [
        { name: 'hero', variant: 'centered', content: { eyebrow: 'You are in', title: 'Thank you', lede: 'Tell people what happens next and when. If you are sending an email, say who it comes from.', cta: { label: 'Back to the site', url: '/' }, secondary: { label: 'What happens next', url: '#benefits' } } },
        { ...benefits('What happens next', 'Set expectations while you have their attention.', [
            { title: 'Check your inbox', body: 'Say what you sent and how long it takes to arrive.' },
            { title: 'Add us to your contacts', body: 'Give the address your emails come from.' },
            { title: 'While you wait', body: 'Point to one useful thing to read or watch.' },
        ]) },
    ],
    about: [
        siteNav,
        { name: 'hero', variant: 'split', content: { eyebrow: 'About us', title: 'Why you started, in one line', lede: 'Tell the short version: what you noticed, what you built and who it helps.', cta: { label: 'Get in touch', url: '#contact' }, secondary: { label: 'What we believe', url: '#benefits' } } },
        benefits('What we believe', 'Three principles you would defend, even when it costs you.', [
            { title: 'A principle', body: 'Say what it means in practice, with an example.' },
            { title: 'Another principle', body: 'Avoid words every company uses.' },
            { title: 'One more', body: 'Choose something customers can actually notice.' },
        ]),
        { name: 'team', id: 'team', content: {} },
        { name: 'cta', id: 'contact', content: { ctaTitle: 'Come and say hello', ctaLede: 'Tell people the best way to reach you.', cta: { label: 'Email us', url: 'mailto:' }, secondary: { label: 'Meet the team', url: '#team' } } },
    ],
    contact: [
        siteNav,
        { name: 'hero', variant: 'centered', form: true, id: 'contact', content: { eyebrow: 'Contact', title: 'Talk to us', lede: 'Say who replies and how long it usually takes.', cta: { label: 'Email us', url: 'mailto:' }, secondary: { label: 'Other ways to reach us', url: '#benefits' } } },
        benefits('Other ways to reach us', 'Keep the ones you use and delete the rest.', [
            { title: 'Phone', body: 'Your number, and the hours someone answers.' },
            { title: 'Visit', body: 'Your address, and anything helpful about getting there.' },
            { title: 'Social', body: 'The account you check most often.' },
        ]),
        questions([
            { question: 'How fast will you reply?', answer: 'Give an honest time.' },
            { question: 'Where can I get help with an order?', answer: 'Send people to the right place first time.' },
        ]),
    ],
};

export const isPageStarter = (name) => Object.prototype.hasOwnProperty.call(PAGE_STARTERS, name);

const findByClass = (spec, name) => {
    if (String(spec?.settings?.cssClasses || '').split(' ').includes(name)) return spec;
    for (const child of spec?.children || []) { const found = findByClass(child, name); if (found) return found; }
    return null;
};

// Returns the section specs for a starter. `convertForm` swaps the hero's buttons for a Convert form;
// without Convert the buttons stay, because a form that goes nowhere is worse than none.
export function composeStarter(name, { composePage, tokens, convertForm = false } = {}) {
    if (!isPageStarter(name)) return null;
    const sections = PAGE_STARTERS[name];
    const { children } = composePage(sections, { tokens });
    children.forEach((child, index) => {
        const section = sections[index];
        if (section.id) child.settings.cssId = section.id;
        // A landscape frame: the portrait one pushes the rest of an unfinished page below the fold.
        const media = section.name === 'hero' && findByClass(child, 'ink-arch-media--portrait');
        if (media) media.settings.cssClasses = 'ink-arch-media';
        if (!section.form || !convertForm) return;
        const stack = findByClass(child, 'ink-arch-stack');
        if (!stack) return;
        stack.children = stack.children.filter((entry) => entry.settings.cssClasses !== 'ink-arch-row');
        stack.children.push({ type: 'convert-form', settings: { form_id: '', layout: 'stacked', button_text: '' } });
    });
    return children;
}
