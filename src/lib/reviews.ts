/** Reviews, as the page and the server both see them. */
export const REVIEW_BUCKET = "review-media";
export const MAX_PHOTOS = 4;
export const REVIEW_COLUMNS = "id, product_id, user_id, author_name, rating, body, photos, video, poster, status, like_count, comment_count, created_at";

export interface Review {
  id: string;
  product_id: string;
  user_id: string;
  author_name: string;
  rating: number;
  body: string | null;
  photos: string[];
  video: string | null;
  poster: string | null;
  status: "waiting" | "shown" | "hidden";
  like_count: number;
  comment_count: number;
  created_at: string;
}

export interface ReviewComment {
  id: string;
  user_id: string;
  author_name: string;
  from_shop: boolean;
  body: string;
  created_at: string;
}

export const mediaUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${REVIEW_BUCKET}/${path}`;

/** Every file of a review, for deleting them together with it. */
export const filesOf = (r: Pick<Review, "photos" | "video" | "poster">) =>
  [...r.photos, r.video, r.poster].filter((f): f is string => Boolean(f));

export const average = (reviews: Pick<Review, "rating">[]) =>
  reviews.length === 0 ? 0 : Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10;
