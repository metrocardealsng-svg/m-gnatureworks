# M&G NatureWorks CMS — implementation and handover

## What is in this branch
- `/admin/`: private, no-index admin sign-in and dashboard.
- Product submissions: admins can submit products; submissions remain pending.
- Media uploads: JPG/PNG/WebP up to 5 MB; files are stored in Supabase Storage and metadata is pending.
- Owner approval queue: owner can publish or reject pending product/media submissions.
- `/supabase/schema.sql`: tables, role helpers, RLS policies and storage bucket/policies.

## Important status
This is a CMS foundation, not a completed production handover. It is not connected to a Supabase project yet. The public-facing website still renders its existing hard-coded content. Public product/media rendering from approved CMS records is a follow-up integration step after the institute's Supabase project is provisioned and tested.

## Setup checklist
1. The institute should own its Supabase organisation/project and retain billing and recovery ownership.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. In Supabase Authentication, disable public sign-ups. Invite/create the owner and 1–2 staff accounts. Require strong unique passwords and enable MFA for the owner where available.
4. In SQL Editor, provision the exact auth user IDs in `public.admin_profiles`. Example statements are at the bottom of the schema. Set one role to `owner`; set staff to `content_admin` or `editor`.
5. Copy the Project URL and publishable/anon key into `admin/config.js`. These browser values are public by design; never put a service-role key here.
6. Deploy the branch to a Vercel preview and test sign-in, role restrictions, upload limits and approval flow before merging/deploying to production.

## Roles and safeguards
- Owner: review/publish/reject submissions, manage admin profiles, delete records and media.
- Content admin/editor: submit product and media records only; cannot publish, delete records, or manage accounts.
- RLS policies are the actual security boundary. Hiding buttons in the UI is not security.
- The storage bucket is public-read for website display; uploads require authenticated role membership and are restricted to image MIME types and 5 MB.
- Admin route is not linked from public navigation and carries noindex/nofollow, but obscurity is not authentication. Supabase Auth and RLS enforce access.

## Handover and operations
- Keep the institute owner as the Supabase project owner and Vercel project owner.
- Give staff only their own CMS credentials; never share the owner's account.
- Do not grant staff GitHub, Vercel, domain registrar, Supabase owner, or service-role access for routine content updates.
- Keep a recovery owner account and document who can revoke staff access.
- Review published medical/product wording before release. No unverified efficacy, treatment, cure or clinical claims should be published.
- Back up the database and periodically test restore. Store source code and deployment credentials separately from CMS logins.

## Current limitations / next implementation stage
- The public website is not yet reading published CMS product/media rows.
- Product editing is currently submission-based; edits to existing published items should be introduced as versioned change requests rather than granting staff direct update rights.
- General pages, research articles, education entries, testimonials and gallery ordering need additional CMS tables/forms before they can be edited from this dashboard.
- Add audit events and an owner-only admin invitation workflow before a wider staff rollout.
