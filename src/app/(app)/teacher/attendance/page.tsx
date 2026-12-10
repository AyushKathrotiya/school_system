import { redirect } from "next/navigation";

// The Attendance tab shows today's classes, which live on the teacher home screen.
export default function TeacherAttendanceTab() {
  redirect("/teacher");
}
