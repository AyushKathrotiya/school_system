import { sql } from "drizzle-orm";
import { classes } from "@/db/schema";

/**
 * SQL condition: the class belongs to the school's current academic year. Next year's classes
 * (created during promotion, D-017) stay out of today's screens until "Start new year".
 */
export const inCurrentYear = () =>
  sql`${classes.academicYearId} = (select ay.id from academic_years ay where ay.school_id = ${classes.schoolId} and ay.is_current)`;
