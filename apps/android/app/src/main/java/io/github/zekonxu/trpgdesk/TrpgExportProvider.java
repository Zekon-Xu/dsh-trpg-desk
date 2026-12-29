package io.github.zekonxu.trpgdesk;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/**
 * Zero-dependency ContentProvider exposing exported campaign JSON saves
 * under content://io.github.zekonxu.trpgdesk.exports/<filename> for Android Share Sheet.
 */
public final class TrpgExportProvider extends ContentProvider {

    public static final String AUTHORITY = "io.github.zekonxu.trpgdesk.exports";

    @Override
    public boolean onCreate() {
        return true;
    }

    private File resolveSafeExportFile(Uri uri) throws FileNotFoundException {
        Context ctx = getContext();
        if (ctx == null || uri == null) {
            throw new FileNotFoundException("Invalid context or URI");
        }
        java.util.List<String> segments = uri.getPathSegments();
        boolean isUpdateApk = segments != null && segments.size() >= 2 && "updates".equals(segments.get(0));
        String rawSegment = uri.getLastPathSegment();
        if (rawSegment == null || rawSegment.trim().isEmpty()) {
            throw new FileNotFoundException("Missing export filename");
        }
        String safeName = rawSegment.replaceAll("[^a-zA-Z0-9._\\-\\u4e00-\\u9fa5]", "_");
        File baseDir = new File(ctx.getFilesDir(), isUpdateApk ? "updates" : "exports");
        File target = new File(baseDir, safeName);
        try {
            String dirCanonical = baseDir.getCanonicalPath();
            String fileCanonical = target.getCanonicalPath();
            if (!fileCanonical.startsWith(dirCanonical + File.separator)) {
                throw new FileNotFoundException("Blocked path traversal");
            }
        } catch (IOException e) {
            throw new FileNotFoundException("Canonical resolution failed");
        }
        if (!target.exists() || !target.isFile()) {
            throw new FileNotFoundException("Export file not found: " + safeName);
        }
        return target;
    }

    @Override
    public Cursor query(
            Uri uri,
            String[] projection,
            String selection,
            String[] selectionArgs,
            String sortOrder
    ) {
        try {
            File file = resolveSafeExportFile(uri);
            String[] cols = projection != null
                    ? projection
                    : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            MatrixCursor cursor = new MatrixCursor(cols, 1);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                    row[i] = file.getName();
                } else if (OpenableColumns.SIZE.equals(cols[i])) {
                    row[i] = file.length();
                } else {
                    row[i] = null;
                }
            }
            cursor.addRow(row);
            return cursor;
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    @Override
    public String getType(Uri uri) {
        if (uri != null) {
            String seg = uri.getLastPathSegment();
            if (seg != null && seg.toLowerCase(java.util.Locale.ROOT).endsWith(".apk")) {
                return "application/vnd.android.package-archive";
            }
        }
        return "application/json";
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolveSafeExportFile(uri);
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("Read-only export provider");
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only export provider");
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only export provider");
    }
}
