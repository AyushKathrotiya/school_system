import { redirect } from "next/navigation";

// The app has no landing page of its own: the school website is a separate project.
// /login sends people who are already logged in to their home screen.
export default function Home() {
  redirect("/login");
}
