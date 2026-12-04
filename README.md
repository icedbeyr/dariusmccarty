# Darius McCarty site

## Edit the store catalog

Open `public/store-items.json` and edit one of the three draft entries. Fill in the name, price in US cents, description, and optional photo. For example, a $25 item uses `"priceCents": 2500`. Put product photos in `public/assets/` and use a path such as `"/assets/shirt.jpg"` for `image`. Add a short photo description in `imageAlt`. Set `published` to `true` when the item is ready to show. Copy a draft entry to add more products.

Store payments go to `$lloggman` through a Cash App link or QR code. The store displays listings and payment instructions. Orders and any shipping details are handled separately.

## Switch Vercel storage to Cloudflare R2

The Vercel functions can use the private `dariusmccarty-media` bucket. Start by saving these values in the Vercel project and in your local, gitignored `.env.migration` file. The endpoint is the **S3 API** URL from the bucket dashboard.

```dotenv
R2_BUCKET=dariusmccarty-media
R2_ENDPOINT=https://your-account-id.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=your-bucket-scoped-access-key-id
R2_SECRET_ACCESS_KEY=your-bucket-scoped-secret
```

Leave `APP_BLOB_PROVIDER` unset in Vercel Production during the copy. Pause writes to the source. Keep `BLOB_READ_WRITE_TOKEN` in the local file so the migration can read the current Vercel store.

```powershell
npm ci
npm run migrate:r2 -- --source=vercel --plan
npm run migrate:r2 -- --source=vercel --copy
npm run migrate:r2 -- --source=vercel --verify
```

If Vercel Blob is still blocked, the Netlify backup can be copied with `--source=netlify` and the existing `NETLIFY_SITE_ID` and `NETLIFY_AUTH_TOKEN`. That backup may omit newer submissions or moderation changes. Reconcile those differences before enabling writes in R2. The script rejects mismatched or extra objects and never deletes or overwrites existing records. Use one source for the copy and verification.

After verification, set `APP_BLOB_PROVIDER=r2` and `APP_READ_ONLY=1` on the Vercel deployment you want to test. Deploy again and check the feeds, a picture, and admin sign-in. Then remove `APP_READ_ONLY`, redeploy, and test a comment and picture upload. Keep the previous store as a backup. Netlify continues to use Netlify Blobs.

The static site is in `public/`. Netlify and Vercel expose the same `/api/` URLs for comments, pictures, and the admin panel. Each host uses its own storage. Select **Other** as the Vercel framework preset and use the repository root. The checked-in `vercel.json` serves `public/`, discovers the Node functions in `api/`, and preserves both old upload redirects.

## Prepare Vercel

1. In the existing Vercel project connected to this GitHub repository, create a **private** Vercel Blob store and connect it to Production. Vercel supplies `BLOB_STORE_ID` and OIDC credentials for the connected deployment. Keep the Blob store private so pending images and moderation records stay behind the site's access checks. [Vercel private storage](https://vercel.com/docs/vercel-blob/private-storage)
2. In Vercel's project environment variables, set `ADMIN_PASSWORD` and `GEMINI_API_KEY` server-side. Copy `MOD_REVIEW_THRESHOLD` and `MOD_REJECT_THRESHOLD` if customized. The default moderation model is `gemini-3.5-flash-lite`. Leave `GEMINI_MODEL` unset for that default or set it to a supported model. Replace any existing override for the deprecated `gemini-2.5-flash`. [Google Gemini release notes](https://aistudio.google.com/docs/changelog#12-01-2026)
3. Set `APP_READ_ONLY=1` in Vercel Production during the copy. When testing a write-enabled preview, connect a separate private Blob store for that environment so preview activity stays out of the production import. Changes to Vercel environment variables take effect on a new deployment. [Vercel environment variables](https://vercel.com/docs/environment-variables)

Set these values before merging the migration pull request if Vercel deploys `main` automatically. Leave the custom domain on Netlify until the copy and verification are complete.

The app accepts pictures up to 4 MiB, leaving space for multipart form fields within Vercel's default function request limit. Published and admin-only pictures are streamed by the API so the underlying Blob URLs stay private. [Vercel function payload limit](https://vercel.com/docs/errors/function_payload_too_large)

## Copy and verify Netlify Blobs

Use Node.js 24. In the repository root, create a local `.env.migration` file with these three values. Git ignores the file.

```dotenv
NETLIFY_SITE_ID=your-netlify-project-id
NETLIFY_AUTH_TOKEN=your-netlify-personal-access-token
BLOB_READ_WRITE_TOKEN=your-private-vercel-blob-read-write-token
```

Get the Netlify Project ID from **Project configuration → General**. Use a Netlify personal access token that can read that site. Use a Vercel Blob read-write token for the same **Production** private store you connected to the project. The migration token is for the local copy, while normal deployments can use the connected store's OIDC credentials. [Netlify Blobs SDK](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) · [Vercel Blob authentication](https://vercel.com/docs/vercel-blob/using-blob-sdk)

Run this inventory while Netlify is still live. Confirm it shows the stores and counts you expect.

```powershell
npm ci
npm run migrate:blobs -- --plan
```

To take the final snapshot, deploy this version on Netlify with `APP_READ_ONLY=1` scoped to Functions in production. Redeploy after setting the variable and confirm a comment or picture POST returns HTTP 503. Reads and admin sign-in still work. Keep the original domain pointed at Netlify while you copy and verify. Pause any other writers to these stores as well. [Netlify function environment variables](https://docs.netlify.com/build/functions/environment-variables/)

```powershell
npm run migrate:blobs -- --copy
npm run migrate:blobs -- --verify
```

The script discovers all site-wide stores and preserves object keys, raw bytes, and custom metadata. This includes comments, images, pending uploads, the moderation log, and censorship flags. Deploy-specific stores are separate in Netlify and the application uses site-wide stores only. Verification checks the exact key inventory, SHA-256 of every record, and its metadata. The script skips matching destination records on retry and stops on mismatches or extra records in the migration namespace. It never deletes records or overwrites a destination record. If a run reports the source changed, leave both sites read-only and reconcile any reported mismatch before switching traffic.

## Switch production traffic

1. With Vercel still read-only, open its deployment URL. Check the homepage feeds, a copied picture, the censorship toggle, and the admin review queue. While using a separate writable test store, also check a harmless comment and image with your own Gemini key before enabling production writes.
2. Add the custom domain to Vercel and apply the DNS records shown for that project. Keep Netlify read-only while DNS changes propagate. Clear `APP_READ_ONLY` in Vercel and redeploy when you're ready for Vercel to accept new writes. [Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain)
3. Verify the live domain, then remove the local migration credentials when finished. Keep the Netlify data as a rollback copy. Once Vercel accepts writes, switching back requires reconciling the newer Vercel records first.
