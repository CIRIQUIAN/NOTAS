ORIGINAL IPHONE IMAGES REQUIRED BEFORE DEPLOYMENT

The owner supplied four images visually in the conversation, but their original binary files are not accessible in this workspace. This branch intentionally does not include replacements or generated artwork.

Expected files:
- iphone-light-header.jpg — light header, back/undo/share/menu icons.
- iphone-light-footer.jpg — light footer, paperclip and compose icons.
- iphone-dark-header.jpg — dark header, back/undo/share/menu icons.
- iphone-dark-footer.jpg — dark footer, paperclip and compose icons.

Preserve the supplied image data. If the originals are PNG, keep their extension and update defaultImage in appearance.mjs and APP_SHELL in sw.js accordingly.
Run npm run check:assets once the original files are present. The browser tests use explicitly labeled fixtures; those fixtures must never be copied here as the final images.
