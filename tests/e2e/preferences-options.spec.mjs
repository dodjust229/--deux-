import { test, expect } from "@playwright/test";

test("le parcours À Deux ouvre le nouvel écran d'entrée v2", async ({ page }) => {
  await page.goto("/?apercu=home");
  await page.getByTestId("enter").click();

  await expect(page.getByTestId("mode-couple")).toBeVisible();
  await expect(page.getByTestId("mode-custom")).toBeVisible();
  await expect(page.getByTestId("mode-anonymous")).toBeDisabled();

  await page.getByTestId("mode-couple").click();
  await expect(page.getByRole("heading", { name: "Ouvre ton salon" })).toBeVisible();
  await expect(page.getByTestId("nickname")).toBeVisible();
  await expect(page.getByTestId("pronoun-il")).toBeVisible();
  await expect(page.getByTestId("pronoun-elle")).toBeVisible();
  await expect(page.getByTestId("pronoun-iel")).toBeVisible();
  await expect(page.getByTestId("relation-couple")).toBeVisible();
  await expect(page.getByTestId("relation-pas-couple")).toBeVisible();
  await expect(page.getByTestId("adult")).toBeVisible();
  await expect(page.getByTestId("enter-submit")).toBeVisible();
});

test("le profil À Deux exige les informations de personnalisation et l'accord 18+", async ({ page }) => {
  await page.goto("/?apercu=home");
  await page.getByTestId("enter").click();
  await page.getByTestId("mode-couple").click();

  await page.getByTestId("nickname").fill("Kev");
  await page.getByTestId("pronoun-elle").click();
  await page.getByTestId("relation-pas-couple").click();
  await page.getByTestId("limite-2").click();

  await page.getByTestId("enter-submit").click();
  await expect(page.getByRole("alert")).toContainText("18 ans ou plus");

  await page.getByTestId("adult").check();
  await expect(page.getByTestId("limite-2")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("relation-pas-couple")).toHaveAttribute("aria-checked", "true");
});

test("l'entrée accepte les trois pronoms et les deux configurations relationnelles", async ({ page }) => {
  await page.goto("/?apercu=home");
  await page.getByTestId("enter").click();
  await page.getByTestId("mode-couple").click();

  for (const pronoun of ["il", "elle", "iel"]) {
    await page.getByTestId(`pronoun-${pronoun}`).click();
    await expect(page.getByTestId(`pronoun-${pronoun}`)).toHaveAttribute("aria-checked", "true");
  }

  for (const relation of ["couple", "pas-couple"]) {
    await page.getByTestId(`relation-${relation}`).click();
    await expect(page.getByTestId(`relation-${relation}`)).toHaveAttribute("aria-checked", "true");
  }
});
