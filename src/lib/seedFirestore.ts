import { collection, doc, getDocs, limit, query, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getCoordinatorStaffByEmail } from "@/lib/coordinatorAuth";
import type { Shift, Staff } from "@/types/scheduling";

const now = new Date().toISOString();

type MockStaffSeed = Omit<Staff, "createdAt" | "updatedAt">;

function createStaffSeed(
  idNumber: number,
  firstName: string,
  lastName: string,
  email: string,
  department: string,
  maxWeeklyHours: number,
  role: Staff["role"] = "employee"
): MockStaffSeed {
  const paddedId = String(idNumber).padStart(3, "0");

  return {
    id: `staff_${paddedId}`,
    firstName,
    lastName,
    email,
    phoneNumber: `555-${String(1000 + idNumber)}`,
    role,
    department,
    skills: [department, "Patient Care"],
    isActive: true,
    maxWeeklyHours,
  };
}

const cnaNames = [
  ["Ariana", "Price"],
  ["Malik", "Turner"],
  ["Nora", "Dawson"],
  ["Brielle", "Santos"],
  ["Cameron", "Mills"],
  ["Leah", "Brooks"],
  ["Micah", "Hale"],
  ["Jasmine", "Cole"],
  ["Tyler", "Grant"],
  ["Rosa", "Diaz"],
] as const;

const medAidNames = [
  ["Ivy", "Cruz"],
  ["Darren", "Reed"],
  ["Nia", "Jordan"],
  ["Caleb", "Owens"],
  ["Mina", "Patton"],
  ["Sky", "Parker"],
] as const;

const lvnNames = [
  ["Elena", "Ward"],
  ["Tristan", "Foster"],
  ["Monica", "Quinn"],
  ["Harper", "Wade"],
  ["Jonah", "Vega"],
  ["Amira", "Bennett"],
  ["Theo", "Mason"],
  ["Paige", "Hayes"],
  ["Rhett", "Mercer"],
  ["Sonia", "Riley"],
] as const;

const rnNames = [
  ["Maya", "Patel"],
  ["Grace", "Shah"],
  ["Landon", "Price"],
  ["Naomi", "Bell"],
  ["Victor", "Cline"],
] as const;

function toEmail(firstName: string, lastName: string) {
  return `${firstName.toLowerCase()}.${lastName.toLowerCase()}@shiftly.dev`;
}

const mockStaffSeeds: MockStaffSeed[] = [
  ...rnNames.map(([firstName, lastName], index) =>
    createStaffSeed(
      index + 1,
      firstName,
      lastName,
      index === 0 ? "maya.patel@shiftly.dev" : toEmail(firstName, lastName),
      "RN (Registered Nurse)",
      40,
      index === 0 ? "coordinator" : "employee"
    )
  ),
  ...cnaNames.map(([firstName, lastName], index) =>
    createStaffSeed(
      index + 6,
      firstName,
      lastName,
      toEmail(firstName, lastName),
      "CNA (Certified Nursing Assistant)",
      36
    )
  ),
  ...medAidNames.map(([firstName, lastName], index) =>
    createStaffSeed(
      index + 16,
      firstName,
      lastName,
      toEmail(firstName, lastName),
      "Med-Aid",
      34
    )
  ),
  ...lvnNames.map(([firstName, lastName], index) =>
    createStaffSeed(
      index + 22,
      firstName,
      lastName,
      toEmail(firstName, lastName),
      "LVN (Licensed Vocational Nurse)",
      40
    )
  ),
];

function getStartOfWeek(baseDate = new Date()) {
  const result = new Date(baseDate);
  result.setHours(0, 0, 0, 0);

  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);

  return result;
}

function toIsoAt(date: Date, hour: number) {
  const result = new Date(date);
  result.setHours(hour, 0, 0, 0);
  return result.toISOString();
}

function buildMockStaff(): Staff[] {
  return mockStaffSeeds.map((staff) => ({
    ...staff,
    createdAt: now,
    updatedAt: now,
  }));
}

function buildMockShifts(staff: Staff[]): Shift[] {
  const weekStart = getStartOfWeek();
  const creatorId = staff[0]?.id ?? "staff_001";
  const cnaIds = staff
    .filter((staffMember) =>
      (staffMember.department ?? "").includes("CNA (Certified Nursing Assistant)")
    )
    .map((staffMember) => staffMember.id);
  const medAidIds = staff
    .filter((staffMember) => (staffMember.department ?? "") === "Med-Aid")
    .map((staffMember) => staffMember.id);
  const lvnIds = staff
    .filter((staffMember) =>
      (staffMember.department ?? "").includes("LVN (Licensed Vocational Nurse)")
    )
    .map((staffMember) => staffMember.id);
  const rnIds = staff
    .filter((staffMember) =>
      (staffMember.department ?? "").includes("RN (Registered Nurse)")
    )
    .map((staffMember) => staffMember.id);

  const shifts: Shift[] = [];

  for (let index = 0; index < 7; index += 1) {
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + index);
    const dayCode = date.toISOString().slice(0, 10);

    shifts.push({
      id: `shift_${dayCode}_am`,
      title: "Day Shift Coverage",
      location: "North Wing",
      department: "Nursing",
      startTime: toIsoAt(date, 8),
      endTime: toIsoAt(date, 16),
      requiredStaffCount: 2,
      assignedStaffIds: [
        cnaIds[index % cnaIds.length],
        lvnIds[index % lvnIds.length],
      ],
      status: "assigned",
      notes: "Primary care coverage and morning vitals round.",
      createdBy: creatorId,
      createdAt: now,
      updatedAt: now,
    });

    shifts.push({
      id: `shift_${dayCode}_pm`,
      title: "Evening Med Pass",
      location: "South Wing",
      department: "Nursing",
      startTime: toIsoAt(date, 16),
      endTime: toIsoAt(date, 22),
      requiredStaffCount: 2,
      assignedStaffIds: [
        medAidIds[index % medAidIds.length],
        rnIds[index % rnIds.length],
      ],
      status: "assigned",
      notes: "Medication administration and evening handoff.",
      createdBy: creatorId,
      createdAt: now,
      updatedAt: now,
    });
  }

  return shifts;
}

export async function seedMockFirestore(coordinatorEmail: string) {
  const firestore = db;
  const bootstrapCoordinatorEmail = "maya.patel@shiftly.dev";

  if (!firestore) {
    throw new Error("Firebase setup is incomplete.");
  }

  const coordinatorStaff = await getCoordinatorStaffByEmail(coordinatorEmail);
  const anyStaffSnapshot = await getDocs(
    query(collection(firestore, "staff"), limit(1))
  );
  const isBootstrapSeedAllowed =
    anyStaffSnapshot.empty &&
    coordinatorEmail.toLowerCase() === bootstrapCoordinatorEmail;

  if (!coordinatorStaff && !isBootstrapSeedAllowed) {
    throw new Error("Only an active coordinator can seed Firestore.");
  }

  const staff = buildMockStaff();
  const shifts = buildMockShifts(staff);
  const batch = writeBatch(firestore);

  for (const staffMember of staff) {
    const staffRef = doc(collection(firestore, "staff"), staffMember.id);
    batch.set(staffRef, staffMember);
  }

  for (const shift of shifts) {
    const shiftRef = doc(collection(firestore, "shifts"), shift.id);
    batch.set(shiftRef, shift);
  }

  await batch.commit();

  return {
    staffCount: staff.length,
    shiftCount: shifts.length,
  };
}