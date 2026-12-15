package com.example.weaponmod;

import net.minecraft.init.Items;
import net.minecraft.item.ItemStack;
import net.minecraftforge.fml.common.registry.GameRegistry;
import net.minecraft.util.ResourceLocation;

public class ModRecipes
{
    public static void init()
    {
        // steel ingot: iron ingot + coal
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "steel_ingot"),
                null,
                new ItemStack(ModItems.STEEL_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.COAL));

        // obsidian shard: 1 obsidian -> 4 shards
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "obsidian_shard"),
                null,
                new ItemStack(ModItems.OBSIDIAN_SHARD, 4),
                net.minecraft.item.crafting.Ingredient.fromStacks(new ItemStack(net.minecraft.init.Blocks.OBSIDIAN)));

        // ruby: 4 redstone -> 1 ruby
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "ruby"),
                null,
                new ItemStack(ModItems.RUBY_GEM),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.REDSTONE));

        // Swords
        addSwordRecipe("steel_sword", ModItems.STEEL_INGOT, ModItems.STEEL_SWORD);
        addSwordRecipe("obsidian_sword", ModItems.OBSIDIAN_SHARD, ModItems.OBSIDIAN_SWORD);
        addSwordRecipe("ruby_sword", ModItems.RUBY_GEM, ModItems.RUBY_SWORD);
        addSwordRecipe("emerald_sword", Items.EMERALD, ModItems.EMERALD_SWORD);

        // Bullet: iron ingot + gunpowder -> 4 bullets
        GameRegistry.addShapelessRecipe(
                new ResourceLocation(WeaponMod.MODID, "bullet"), null,
                new ItemStack(ModItems.BULLET, 4),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.IRON_INGOT),
                net.minecraft.item.crafting.Ingredient.fromItem(Items.GUNPOWDER));

        // Pistol
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, "pistol"), null,
                new ItemStack(ModItems.PISTOL),
                "II ", "IRX", " I ",
                'I', Items.IRON_INGOT,
                'R', Items.REDSTONE,
                'X', Items.STICK);

        // Rifle
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, "rifle"), null,
                new ItemStack(ModItems.RIFLE),
                "III", "IRX", " I ",
                'I', Items.IRON_INGOT,
                'R', Items.REDSTONE,
                'X', Items.STICK);
    }

    private static void addSwordRecipe(String name, net.minecraft.item.Item material, net.minecraft.item.Item output)
    {
        GameRegistry.addShapedRecipe(
                new ResourceLocation(WeaponMod.MODID, name),
                null,
                new ItemStack(output),
                "X", "X", "Y",
                'X', material,
                'Y', Items.STICK);
    }
}
