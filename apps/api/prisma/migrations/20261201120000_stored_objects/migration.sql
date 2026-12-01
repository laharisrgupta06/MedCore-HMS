-- M-16 stored_objects: uploaded file bytes for FILE_STORAGE_DRIVER=database, on hosts whose disk
-- does not survive a deploy. Additive only: one new table, nothing existing is changed.
-- Global table: each row is reached only through its hospital-scoped file_attachments.storageKey.

-- CreateTable
CREATE TABLE "stored_objects" (
    "key" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_objects_pkey" PRIMARY KEY ("key")
);
