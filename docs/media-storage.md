# S3 media storage

Inkwell uses Active Storage for uploaded media and generated image variants.
Set these environment variables on the application service to use a private S3 bucket.

```env
ACTIVE_STORAGE_SERVICE=s3
AWS_REGION=us-east-1
S3_BUCKET=your-bucket
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
```

AWS workloads can omit the access key variables and use an IAM role. Grant the
application ListBucket on the bucket and GetObject, PutObject, DeleteObject on its
objects. Keep public access blocked. Active Storage serves signed object URLs.

For S3-compatible providers, also set S3_ENDPOINT to the HTTPS service endpoint.
Set S3_FORCE_PATH_STYLE=true if the provider requires path-style addressing.

Deploy with these variables and restart the application. New uploads use S3.
Existing blobs continue using their recorded storage service until migrated.
Run the migration inside the production container with its existing storage
volume mounted and S3 credentials available.

```sh
bin/rails media:migrate_to_s3
```

The task streams each local blob through a temporary file, verifies its source
checksum, uploads with checksum verification, and switches the blob record only
after S3 confirms the object exists. It stops on failure and can be rerun.
Local files are retained. Existing media URLs continue working. Previously
generated variants are regenerated on demand in S3.

Keep the storage volume mounted. Theme packages and website imports can also
store runtime data on local disk and are separate from uploaded media.
Review representative public images, PDFs, thumbnails, and a new upload after
migration before manually removing retained local media copies.

Thumbnail generation runs on the image request so media library HTML does not
wait for every thumbnail to finish processing.
