package com.example.weaponmod;

import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.util.ActionResult;
import net.minecraft.util.DamageSource;
import net.minecraft.util.EnumActionResult;
import net.minecraft.util.EnumHand;
import net.minecraft.util.EnumParticleTypes;
import net.minecraft.util.SoundCategory;
import net.minecraft.util.math.AxisAlignedBB;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

import java.util.List;

public class GunItem extends Item
{
    private final float damage;
    private final int cooldown;
    private final double range;
    private final float knockback;

    public GunItem(String name, float damage, int cooldown, double range, float knockback)
    {
        this.damage = damage;
        this.cooldown = cooldown;
        this.range = range;
        this.knockback = knockback;
        setRegistryName(WeaponMod.MODID, name);
        setUnlocalizedName(WeaponMod.MODID + "." + name);
        setCreativeTab(net.minecraft.creativetab.CreativeTabs.COMBAT);
        setMaxStackSize(1);
        setMaxDamage(256);
    }

    @Override
    public ActionResult<ItemStack> onItemRightClick(World world, EntityPlayer player, EnumHand hand)
    {
        ItemStack stack = player.getHeldItem(hand);
        if (world.isRemote)
        {
            return new ActionResult<>(EnumActionResult.SUCCESS, stack);
        }

        if (player.getCooldownTracker().hasCooldown(this))
        {
            return new ActionResult<>(EnumActionResult.FAIL, stack);
        }

        if (!player.capabilities.isCreativeMode && !consumeAmmo(player))
        {
            world.playSound(null, player.posX, player.posY, player.posZ,
                    net.minecraft.init.SoundEvents.BLOCK_LEVER_CLICK, SoundCategory.PLAYERS, 0.6F, 1.0F);
            return new ActionResult<>(EnumActionResult.FAIL, stack);
        }

        player.getCooldownTracker().setCooldown(this, cooldown);

        Vec3d start = player.getPositionEyes(1.0F);
        Vec3d look = player.getLookVec();
        Vec3d end = start.add(look.scale(range));

        Entity target = findTarget(world, player, start, look, end);

        if (target != null)
        {
            target.attackEntityFrom(DamageSource.causePlayerDamage(player), damage);
            target.addVelocity(look.x * knockback, 0.1D, look.z * knockback);
            target.velocityChanged = true;
        }

        world.spawnParticle(EnumParticleTypes.SMOKE_LARGE,
                start.x + look.x * 0.5, start.y + look.y * 0.5, start.z + look.z * 0.5,
                look.x * 0.3, look.y * 0.3, look.z * 0.3);
        world.playSound(null, player.posX, player.posY, player.posZ,
                net.minecraft.init.SoundEvents.ENTITY_GENERIC_EXPLODE, SoundCategory.PLAYERS, 0.7F, 2.0F);

        stack.damageItem(1, player);
        return new ActionResult<>(EnumActionResult.SUCCESS, stack);
    }

    private Entity findTarget(World world, EntityPlayer player, Vec3d start, Vec3d look, Vec3d end)
    {
        RayTraceResult blockHit = world.rayTraceBlocks(start, end, false, true, false);
        double maxDist = range;
        if (blockHit != null)
        {
            maxDist = start.distanceTo(blockHit.hitVec);
        }

        Entity closest = null;
        double closestDist = maxDist;
        AxisAlignedBB searchBox = player.getEntityBoundingBox().expand(look.x * range, look.y * range, look.z * range).grow(1.0D);
        List<Entity> entities = world.getEntitiesWithinAABBExcludingEntity(player, searchBox);
        for (Entity e : entities)
        {
            if (!e.canBeCollidedWith()) continue;
            RayTraceResult hit = e.getEntityBoundingBox().grow(0.3D).calculateIntercept(start, end);
            if (hit == null) continue;
            double d = start.distanceTo(hit.hitVec);
            if (d < closestDist)
            {
                closestDist = d;
                closest = e;
            }
        }
        return closest;
    }

    private boolean consumeAmmo(EntityPlayer player)
    {
        for (int i = 0; i < player.inventory.getSizeInventory(); i++)
        {
            ItemStack s = player.inventory.getStackInSlot(i);
            if (!s.isEmpty() && s.getItem() == ModItems.BULLET)
            {
                s.shrink(1);
                if (s.isEmpty())
                {
                    player.inventory.setInventorySlotContents(i, ItemStack.EMPTY);
                }
                return true;
            }
        }
        return false;
    }
}
