namespace :media do
  desc "Copy existing local uploads to S3 and switch each verified blob to S3"
  task migrate_to_s3: :environment do
    target = ActiveStorage::Blob.services.fetch("s3")
    migrated = 0
    ActiveStorage::Blob.where(service_name: "local").find_each do |blob|
      blob.with_lock do
        next unless blob.service_name == "local"

        # open verifies the source checksum and uses a tempfile for large uploads.
        blob.open do |file|
          target.upload(blob.key, file, checksum: blob.checksum,
            content_type: blob.content_type, filename: blob.filename, disposition: :inline)
        end
        raise "S3 verification failed for blob #{blob.id}" unless target.exist?(blob.key)

        blob.update!(service_name: "s3")
        migrated += 1
      end
    end
    puts "Migrated #{migrated} blobs to S3. Local copies retained."
  end
end
