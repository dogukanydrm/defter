import {expect,type Page} from '@playwright/test';
export async function inlineTools(page:Page){
  await expect(page.getByLabel('Yazı rengi',{exact:true})).toBeVisible();
}
