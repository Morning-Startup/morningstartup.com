This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Banner maker

`/banner` makes 1920 x 1080 speaker banners for Meetup, for one to six speakers. It isn't linked from the menu or indexed by search engines. Everything runs in the browser except background removal, which sends the photo through `/api/banner/cutout` to a Hugging Face Space. If that fails, or no passcode is entered, a smaller model in the browser does it instead.

That route needs two environment variables: `HF_TOKEN`, a read-only Hugging Face token, and `BANNER_PASSCODE`, which organisers type on the page. `BANNER_SPACE` is optional and points it at another Space with the same API as `not-lain/background-removal`.

The model, fonts and their licences are listed in `public/banner/NOTICE.txt`. The `onnxruntime-web` files are copied into `public/banner/ort` by `scripts/copy-ort.js` before `dev` and `build`.
