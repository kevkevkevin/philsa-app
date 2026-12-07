import { playerPhotoSize, playerPhotoSourceLimit, playerPhotoSourceTypes } from "./player-photo";

export async function preparePlayerPhoto(file: File) {
  if (!playerPhotoSourceTypes.some((type) => type === file.type)) throw new Error("Choose a JPEG, PNG, or WebP image.");
  if (file.size > playerPhotoSourceLimit) throw new Error("Choose a photo under 12 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("This image couldn’t be read. Choose another photo."); });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = playerPhotoSize;
    const context = canvas.getContext("2d");
    const crop = Math.min(image.naturalWidth, image.naturalHeight);
    if (!context || !crop) throw new Error("This image couldn’t be read. Choose another photo.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, playerPhotoSize, playerPhotoSize);
    context.drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2, crop, crop,
      0, 0, playerPhotoSize, playerPhotoSize);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((photo) => {
      if (photo?.type === "image/jpeg") resolve(photo);
      else reject(new Error("This image couldn’t be prepared. Choose another photo."));
    }, "image/jpeg", 0.86));
  } finally {
    URL.revokeObjectURL(url);
  }
}
